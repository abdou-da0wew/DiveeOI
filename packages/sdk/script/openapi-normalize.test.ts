import { describe, expect, it } from "bun:test"
import { normalizeOpenApiDocument } from "./openapi-normalize"

describe("normalizeOpenApiDocument", () => {
  it("inlines extracted anonymous object schemas only at request-body boundaries", () => {
    const bodySchema = {
      type: "object",
      properties: {
        agent: { type: "string" },
        parts: { type: "array", items: { $ref: "#/components/schemas/TextPart" } },
      },
      required: ["parts"],
    }
    const document = {
      components: { schemas: { Objects_109: bodySchema, TextPart: { type: "object" } } },
      paths: {
        "/session/{sessionID}/prompt_async": {
          post: {
            requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Objects_109" } } } },
            responses: { "200": { content: { "application/json": { schema: { $ref: "#/components/schemas/Objects_109" } } } } },
          },
        },
      },
    }

    const result = normalizeOpenApiDocument(document)
    const operation = (result.paths as Record<string, Record<string, unknown>>)["/session/{sessionID}/prompt_async"].post as Record<string, unknown>
    const requestBody = operation.requestBody as { content: Record<string, { schema: unknown }> }
    const response = operation.responses as Record<string, { content: Record<string, { schema: unknown }> }>

    expect(requestBody.content["application/json"].schema).toEqual(bodySchema)
    expect(response["200"].content["application/json"].schema).toEqual({ $ref: "#/components/schemas/Objects_109" })
  })

  it("rewrites identical Config_N component references to the canonical Config schema", () => {
    const config = { type: "object", properties: { shell: { type: "string" } } }
    const document = {
      components: {
        schemas: {
          Config: config,
          Config_1: { properties: { shell: { type: "string" } }, type: "object" },
          Config_2: { type: "object", properties: { other: { type: "boolean" } } },
        },
      },
      paths: {
        "/config": {
          patch: {
            requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Config_1" } } } },
          },
        },
      },
    }

    const result = normalizeOpenApiDocument(document)
    const schemas = (result.components as { schemas: Record<string, unknown> }).schemas
    const operation = (result.paths as Record<string, Record<string, unknown>>)["/config"].patch as Record<string, unknown>
    const requestBody = operation.requestBody as { content: Record<string, { schema: unknown }> }

    expect(schemas).not.toHaveProperty("Config_1")
    expect(schemas).toHaveProperty("Config_2")
    expect(requestBody.content["application/json"].schema).toEqual({ $ref: "#/components/schemas/Config" })
  })

  it("leaves named request-body schemas untouched", () => {
    const reference = { $ref: "#/components/schemas/PromptPayload" }
    const document = {
      components: { schemas: { Config: { type: "object" }, PromptPayload: { type: "object" } } },
      paths: {
        "/session": {
          post: { requestBody: { content: { "application/json": { schema: reference } } } },
        },
      },
    }

    const result = normalizeOpenApiDocument(document)
    const operation = (result.paths as Record<string, Record<string, unknown>>)["/session"].post as Record<string, unknown>
    const requestBody = operation.requestBody as { content: Record<string, { schema: unknown }> }
    expect(requestBody.content["application/json"].schema).toEqual(reference)
  })
})
