import { createHash } from "node:crypto"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import * as ts from "typescript"
import { Schema } from "effect"
import * as CoenxVideo from "../src/tool/coenx-video"
import * as CoenxSandbox from "../src/tool/coenx-sandbox"

const ROOT = path.resolve(import.meta.dir, "../../..")
const OUTPUTS = {
  schemas: path.join(ROOT, "docs/coenx-api-schema-manifest.json"),
  lsp: path.join(ROOT, "docs/coenx-api-lsp-manifest.json"),
  reference: path.join(ROOT, "docs/coenx-video-api-reference.generated.md"),
  examples: path.join(ROOT, "docs/coenx-api-usage-examples.generated.md"),
} as const

type ToolMetadata = {
  id: string
  description: string
  schema: Schema.Decoder<unknown>
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson)
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, sortJson(nested)]),
    )
  }
  return value
}

function canonicalJson(value: unknown) {
  return JSON.stringify(sortJson(value))
}

function sha256(value: unknown) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex")
}

function propertyName(node: ts.PropertyName, source: ts.SourceFile) {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return node.text
  return node.getText(source)
}

function findProperty(node: ts.Node, name: string, source: ts.SourceFile): ts.Expression | undefined {
  let found: ts.Expression | undefined
  const visit = (current: ts.Node) => {
    if (found) return
    if (ts.isPropertyAssignment(current) && propertyName(current.name, source) === name) {
      found = current.initializer
      return
    }
    ts.forEachChild(current, visit)
  }
  visit(node)
  return found
}

function literalText(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  return undefined
}

function evaluateDescription(node: ts.Expression | undefined, id: string, source: ts.SourceFile): string | undefined {
  if (!node) return undefined
  const direct = literalText(node)
  if (direct !== undefined) return direct
  if (ts.isParenthesizedExpression(node)) return evaluateDescription(node.expression, id, source)
  if (ts.isConditionalExpression(node)) {
    const condition = node.condition
    if (ts.isBinaryExpression(condition) && [
      ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken,
      ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ].includes(condition.operatorToken.kind)) {
      const left = condition.left.getText(source)
      const right = literalText(condition.right)
      if (right !== undefined && (left === "kind" || left.endsWith(".kind"))) {
        const equal = id === right
        const positive = condition.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken ||
          condition.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
        return evaluateDescription(equal === positive ? node.whenTrue : node.whenFalse, id, source)
      }
    }
    const whenTrue = evaluateDescription(node.whenTrue, id, source)
    const whenFalse = evaluateDescription(node.whenFalse, id, source)
    return whenTrue ?? whenFalse
  }
  return undefined
}

function resolveToolDefinitions(file: string, namespace: Record<string, unknown>): ToolMetadata[] {
  const sourceText = ts.sys.readFile(file)
  if (sourceText === undefined) throw new Error("Cannot read Coenx tool source: " + file)
  const source = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const declarations = new Map<string, ts.Expression>()
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.initializer) {
        declarations.set(declaration.name.text, declaration.initializer)
      }
    }
  }

  const result: ToolMetadata[] = []
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!declaration.initializer || !ts.isCallExpression(declaration.initializer)) continue
      const call = declaration.initializer
      if (!ts.isPropertyAccessExpression(call.expression) ||
          call.expression.expression.getText(source) !== "Tool" ||
          call.expression.name.text !== "define") continue

      const id = literalText(call.arguments[0])
      if (!id) throw new Error("Coenx Tool.define must use a literal ID in " + file)

      let definitionExpression = call.arguments[1]
      if (definitionExpression && ts.isCallExpression(definitionExpression) &&
          ts.isIdentifier(definitionExpression.expression)) {
        const helper = declarations.get(definitionExpression.expression.text)
        if (helper) definitionExpression = helper
      }

      const parameterName = findProperty(definitionExpression, "parameters", source)
      const parameterKey = parameterName && ts.isIdentifier(parameterName) ? parameterName.text : undefined
      if (!parameterKey) throw new Error("Coenx tool has no statically declared parameter schema: " + id)
      const schema = namespace[parameterKey]
      if (!schema || (typeof schema !== "object" && typeof schema !== "function")) {
        throw new Error("Coenx tool schema export is missing: " + parameterKey + " for " + id)
      }

      const descriptionExpression = findProperty(definitionExpression, "description", source)
      const description = evaluateDescription(descriptionExpression, id, source)
      if (!description?.trim()) throw new Error("Coenx tool description is missing or dynamic: " + id)

      result.push({ id, description: description.trim(), schema: schema as Schema.Decoder<unknown> })
    }
  }
  return result
}

function requiredProperties(schema: unknown): string[] {
  if (!schema || typeof schema !== "object") return []
  const root = (schema as { schema?: unknown }).schema
  if (!root || typeof root !== "object") return []
  const required = (root as { required?: unknown }).required
  return Array.isArray(required) ? required.filter((value): value is string => typeof value === "string").sort() : []
}

function properties(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== "object") return {}
  const root = (schema as { schema?: unknown }).schema
  if (!root || typeof root !== "object") return {}
  const value = (root as { properties?: unknown }).properties
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function exampleValue(schema: unknown, name: string): unknown {
  if (!schema || typeof schema !== "object") return "<replace with " + name + ">"
  const record = schema as Record<string, unknown>
  if (Object.hasOwn(record, "const")) return record.const
  if (Array.isArray(record.enum) && record.enum.length) return record.enum[0]

  for (const key of ["anyOf", "oneOf"] as const) {
    const variants = record[key]
    if (!Array.isArray(variants)) continue
    const selected = variants.find((variant) => {
      if (!variant || typeof variant !== "object") return false
      const type = (variant as Record<string, unknown>).type
      return type !== "null" && !(Array.isArray(type) && type.every((value) => value === "null"))
    }) ?? variants[0]
    return exampleValue(selected, name)
  }

  const type = Array.isArray(record.type)
    ? record.type.find((value) => value !== "null")
    : record.type
  if (type === "object") {
    const nestedProperties = record.properties && typeof record.properties === "object"
      ? record.properties as Record<string, unknown>
      : {}
    const required = Array.isArray(record.required)
      ? record.required.filter((value): value is string => typeof value === "string").sort()
      : []
    return Object.fromEntries(required.map((key) => [key, exampleValue(nestedProperties[key], key)]))
  }
  if (type === "array") {
    const minimum = typeof record.minItems === "number" ? Math.max(0, Math.min(record.minItems, 3)) : 0
    const item = exampleValue(record.items, name + " item")
    return Array.from({ length: minimum }, () => item)
  }
  if (type === "integer" || type === "number") {
    if (typeof record.minimum === "number") return record.minimum
    if (typeof record.maximum === "number" && record.maximum < 0) return record.maximum
    return 1
  }
  if (type === "boolean") return true
  if (type === "string") return "<replace with " + name + ">"
  return "<replace with " + name + ">"
}

function exampleParameters(schema: unknown) {
  const required = requiredProperties(schema)
  const props = properties(schema)
  return Object.fromEntries(required.map((name) => [name, exampleValue(props[name], name)]))
}

function resolveCanonicalTools(): ToolMetadata[] {
  const registered = CoenxVideo.COENX_TOOLS.map((definition) => definition.id)
  const definitions = [
    ...resolveToolDefinitions(path.join(ROOT, "packages/server/src/tool/coenx-video.ts"), CoenxVideo),
    ...resolveToolDefinitions(path.join(ROOT, "packages/server/src/tool/coenx-sandbox.ts"), CoenxSandbox),
  ]
  const ids = definitions.map((definition) => definition.id)
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index)
  const missing = registered.filter((id) => !ids.includes(id))
  const unregistered = ids.filter((id) => !registered.includes(id))
  if (duplicates.length || missing.length || unregistered.length) {
    throw new Error(
      "Coenx API source inventory mismatch. Duplicates: " + duplicates.join(", ") +
      "; missing definitions: " + missing.join(", ") +
      "; definitions not registered in COENX_TOOLS: " + unregistered.join(", "),
    )
  }
  return definitions.sort((left, right) => left.id.localeCompare(right.id))
}

function createManifests(definitions: ToolMetadata[]) {
  const tools = Object.fromEntries(
    definitions.map((definition) => {
      const parameterSchema = Schema.toJsonSchemaDocument(definition.schema)
      const schemaSha256 = sha256(parameterSchema)
      const props = properties(parameterSchema)
      const required = requiredProperties(parameterSchema)
      const parameters = Object.keys(props).sort().map((name) => ({
        name,
        required: required.includes(name),
        schema: props[name],
      }))
      const summary = definition.description.split(/(?<=[.!?])\s/, 1)[0] ?? definition.description

      return [
        definition.id,
        {
          description: definition.description,
          schemaSha256,
          parameterSchema,
          lsp: {
            completion: {
              label: definition.id,
              kind: "function",
              detail: summary,
              insertText: definition.id,
            },
            hover: { markdown: definition.description, schemaSha256 },
            signature: {
              label: definition.id + "(...)",
              parameters,
              required,
              schemaSha256,
            },
          },
        },
      ]
    }),
  )

  const schemas = {
    format: "diveeoi.coenx-api-schema-manifest",
    version: 2,
    schemaDialect: "https://json-schema.org/draft/2020-12/schema",
    source: "COENX_TOOLS + Tool.define parameter schemas/descriptions",
    tools,
  }
  const lsp = {
    format: "diveeoi.coenx-api-lsp-manifest",
    version: 1,
    language: "coenx-ts",
    languageVersion: 1,
    astVersion: 1,
    source: "docs/coenx-api-schema-manifest.json",
    tools: Object.fromEntries(
      Object.entries(tools).map(([name, definition]) => [
        name,
        (definition as { lsp: unknown }).lsp,
      ]),
    ),
  }
  const rows = definitions.map((definition) => {
    const schema = Schema.toJsonSchemaDocument(definition.schema)
    const required = requiredProperties(schema)
    const optional = Object.keys(properties(schema)).filter((name) => !required.includes(name)).sort()
    const description = definition.description.replaceAll("|", "\\|").replace(/\s+/g, " ").trim()
    return "| " + definition.id + " | " + (required.join(", ") || "—") +
      " | " + (optional.join(", ") || "—") + " | " + description + " |"
  })
  const examples = [
    "# Coenx server tool usage templates",
    "",
    "> Generated from the canonical server tool schemas. These are non-executable scaffolds: replace every string placeholder with real project data and validate the request before execution. Only required parameters are included; optional parameters are intentionally omitted.",
    "",
    ...definitions.flatMap((definition) => {
      const entry = tools[definition.id] as { schemaSha256: string; parameterSchema: unknown }
      return [
        "## " + definition.id,
        "",
        definition.description,
        "",
        "- Schema SHA-256: " + entry.schemaSha256,
        "- Required parameter template:",
        "",
        "```json",
        JSON.stringify(exampleParameters(entry.parameterSchema), null, 2),
        "```",
        "",
      ]
    }),
  ].join("\n")

  const reference = [
    "# Coenx server tool API reference",
    "",
    "> Generated from the canonical runtime registration inventory and tool definitions. Do not edit by hand; update Tool.define and COENX_TOOLS, then run bun script/coenx-api-manifest.ts.",
    "",
    "- API tools: **" + definitions.length + "**",
    "- Parameter schemas: JSON Schema draft 2020-12.",
    "- LSP completion, hover and signature metadata: docs/coenx-api-lsp-manifest.json.",
    "- Schema-derived request scaffolds: docs/coenx-api-usage-examples.generated.md.",
    "",
    "| Tool | Required parameters | Optional parameters | Description |",
    "|---|---|---|---|",
    ...rows,
    "",
  ].join("\n")

  return {
    [OUTPUTS.schemas]: JSON.stringify(schemas, null, 2) + "\n",
    [OUTPUTS.lsp]: JSON.stringify(lsp, null, 2) + "\n",
    [OUTPUTS.reference]: reference,
    [OUTPUTS.examples]: examples,
  }
}

export async function createCoenxApiSchemaManifest() {
  return createManifests(resolveCanonicalTools())
}

async function main() {
  const generated = await createCoenxApiSchemaManifest()
  const check = process.argv.includes("--check")
  const stale: string[] = []
  for (const [file, content] of Object.entries(generated)) {
    if (check) {
      const existing = await readFile(file, "utf8").catch(() => "")
      if (existing !== content) stale.push(path.relative(ROOT, file))
    } else {
      await writeFile(file, content)
      console.log("Updated " + path.relative(ROOT, file))
    }
  }
  if (check && stale.length) {
    console.error("Coenx API metadata is stale. Regenerate these files:")
    for (const file of stale) console.error("- " + file)
    process.exitCode = 1
    return
  }
  if (check) console.log("Coenx API schemas, LSP metadata, reference and usage templates are up to date.")
}

if (import.meta.main) await main()
