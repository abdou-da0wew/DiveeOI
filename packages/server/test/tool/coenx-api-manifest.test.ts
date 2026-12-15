import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import path from "node:path"

const root = path.resolve(import.meta.dir, "../../../..")
const read = (relative: string) => readFile(path.join(root, relative), "utf8")

type SchemaManifest = {
  tools: Record<
    string,
    {
      description: string
      schemaSha256: string
      parameterSchema: unknown
      lsp: {
        completion: { label: string; kind: string; detail: string; insertText: string }
        hover: { markdown: string; schemaSha256: string }
        signature: { label: string; parameters: unknown[]; required: string[]; schemaSha256: string }
      }
    }
  >
}

function canonicalServerToolIds(source: string, sandbox: string): string[] {
  const definitions = new Map<string, string>()
  const declaration = /export const (\w+) = Tool\.define\(\s*["'](coenx_[a-z_]+)["']/g
  for (const text of [source, sandbox]) {
    for (const [, identifier, id] of text.matchAll(declaration)) definitions.set(identifier!, id!)
  }

  const start = source.indexOf("export const COENX_TOOLS")
  const end = source.indexOf("] as const", start)
  if (start < 0 || end < 0) throw new Error("COENX_TOOLS inventory declaration was not found")
  const inventory = source.slice(start, end)
  const identifiers = [...inventory.matchAll(/\b((?:CoenxVideo|CoenxSandbox)\w*Tool)\b/g)].map(([, id]) => id!)
  return identifiers.map((identifier) => {
    const id = definitions.get(identifier)
    if (!id) throw new Error("COENX_TOOLS references a missing Tool.define declaration: " + identifier)
    return id
  }).sort()
}

describe("Coenx API metadata reconciliation", () => {
  test("schema, LSP metadata and API reference regenerate deterministically", () => {
    const result = Bun.spawnSync(
      [process.execPath, "script/coenx-api-manifest.ts", "--check"],
      { cwd: path.join(root, "packages/server"), stdout: "pipe", stderr: "pipe" },
    )
    expect(result.exitCode, result.stderr.toString()).toBe(0)
    expect(result.stdout.toString()).toContain("schemas, LSP metadata, reference and usage templates are up to date")
  }, 60_000)

  test("generated schemas and editor metadata cover the exact runtime inventory", async () => {
    const schemaManifest = JSON.parse(await read("docs/coenx-api-schema-manifest.json")) as SchemaManifest
    const lspManifest = JSON.parse(await read("docs/coenx-api-lsp-manifest.json")) as {
      tools: Record<string, SchemaManifest["tools"][string]["lsp"]>
    }
    const reference = await read("docs/coenx-video-api-reference.generated.md")
    const examples = await read("docs/coenx-api-usage-examples.generated.md")
    const [source, sandbox] = await Promise.all([
      read("packages/server/src/tool/coenx-video.ts"),
      read("packages/server/src/tool/coenx-sandbox.ts"),
    ])
    const registered = canonicalServerToolIds(source, sandbox)
    const schemaNames = Object.keys(schemaManifest.tools).sort()
    const lspNames = Object.keys(lspManifest.tools).sort()

    expect(registered).toHaveLength(11)
    expect(schemaNames).toEqual(registered)
    expect(lspNames).toEqual(registered)

    for (const name of registered) {
      const schema = schemaManifest.tools[name]!
      const lsp = lspManifest.tools[name]!
      expect(schema.description.length).toBeGreaterThan(20)
      expect(schema.schemaSha256).toMatch(/^[a-f0-9]{64}$/)
      expect(lsp.completion.label).toBe(name)
      expect(lsp.completion.insertText).toBe(name)
      expect(lsp.hover.markdown).toBe(schema.description)
      expect(lsp.hover.schemaSha256).toBe(schema.schemaSha256)
      expect(lsp.signature.schemaSha256).toBe(schema.schemaSha256)
      expect(reference).toContain("| " + name + " |")
      expect(examples).toContain("## " + name)
      expect(examples).toContain("Schema SHA-256: " + schema.schemaSha256)
      const sectionStart = examples.indexOf("## " + name)
      const jsonStart = examples.indexOf("```json", sectionStart) + "```json".length
      const jsonEnd = examples.indexOf("```", jsonStart)
      const examplePayload = JSON.parse(examples.slice(jsonStart, jsonEnd).trim()) as Record<string, unknown>
      const rootSchema = schema.parameterSchema as { schema?: { required?: string[] } }
      expect(Object.keys(examplePayload).sort()).toEqual([...(rootSchema.schema?.required ?? [])].sort())
    }
  })

  test("docs and workspace skill link to generated tool and LSP contracts", async () => {
    const docs = await read("docs/coenx-video.md")
    const skill = await read(".agents/skills/coenx-video/SKILL.md")
    const bundledSkill = await read("packages/db/src/plugin/skill/bundled/coenx-video/SKILL.md")
    for (const content of [docs, skill, bundledSkill]) {
      expect(content).toContain("coenx-video-api-reference.generated.md")
      expect(content).toContain("coenx-api-lsp-manifest.json")
      expect(content).toContain("coenx-api-usage-examples.generated.md")
    }
    expect(skill).toBe(bundledSkill)
  })
})
