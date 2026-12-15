type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`
  }
  return JSON.stringify(value) ?? "undefined"
}

function replaceReference(value: unknown, from: string, to: string): void {
  if (Array.isArray(value)) {
    for (const item of value) replaceReference(item, from, to)
    return
  }
  if (!isRecord(value)) return

  if (value.$ref === from) value.$ref = to
  for (const item of Object.values(value)) replaceReference(item, from, to)
}

function deduplicateConfigSchemas(document: JsonRecord, schemas: JsonRecord): void {
  const canonical = schemas.Config
  if (!canonical) return

  const canonicalValue = stableJson(canonical)
  for (const [name, schema] of Object.entries(schemas)) {
    if (!/^Config_\d+$/.test(name) || stableJson(schema) !== canonicalValue) continue
    replaceReference(document, `#/components/schemas/${name}`, "#/components/schemas/Config")
    delete schemas[name]
  }
}

function inlineAnonymousRequestBodySchemas(document: JsonRecord, schemas: JsonRecord): void {
  const paths = document.paths
  if (!isRecord(paths)) return

  for (const pathItem of Object.values(paths)) {
    if (!isRecord(pathItem)) continue

    for (const operation of Object.values(pathItem)) {
      if (!isRecord(operation) || !isRecord(operation.requestBody)) continue
      const content = operation.requestBody.content
      if (!isRecord(content)) continue

      for (const mediaType of Object.values(content)) {
        if (!isRecord(mediaType) || !isRecord(mediaType.schema)) continue
        const reference = mediaType.schema.$ref
        if (typeof reference !== "string") continue

        const match = reference.match(/^#\/components\/schemas\/(Objects_\d+)$/)
        if (!match) continue
        const schema = schemas[match[1]]
        if (!isRecord(schema) || schema.type !== "object") {
          throw new Error(`Expected ${match[1]} to be an object schema while normalizing request bodies`)
        }
        mediaType.schema = JSON.parse(JSON.stringify(schema)) as JsonRecord
      }
    }
  }
}

/**
 * Keeps generated SDK operation inputs stable when Effect's OpenAPI output
 * extracts anonymous request objects and repeats identical Config schemas.
 * The transformation changes only OpenAPI references, never the wire schema.
 */
export function normalizeOpenApiDocument(document: JsonRecord): JsonRecord {
  const components = document.components
  const schemas = isRecord(components) && isRecord(components.schemas) ? components.schemas : undefined
  if (!schemas) return document

  deduplicateConfigSchemas(document, schemas)
  inlineAnonymousRequestBodySchemas(document, schemas)
  return document
}
