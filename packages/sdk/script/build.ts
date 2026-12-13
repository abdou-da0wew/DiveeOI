#!/usr/bin/env bun
import { fileURLToPath } from "url"

const dir = fileURLToPath(new URL("..", import.meta.url))
process.chdir(dir)

import { $ } from "bun"
import path from "path"
import { normalizeOpenApiDocument } from "./openapi-normalize"

import { createClient } from "@hey-api/openapi-ts"

const generateOpenapi = path.resolve(dir, "../server/script/generate-openapi.ts")

await $`bun run ${generateOpenapi} ${dir}/openapi.json`

const openapiPath = path.resolve(dir, "openapi.json")
const openapiDocument = (await Bun.file(openapiPath).json()) as Record<string, unknown>
normalizeOpenApiDocument(openapiDocument)
await Bun.write(openapiPath, JSON.stringify(openapiDocument, null, 2))

await createClient({
  input: "./openapi.json",
  output: {
    path: "./src/v2/gen",
    tsConfigPath: path.join(dir, "tsconfig.json"),
    clean: true,
  },
  plugins: [
    {
      name: "@hey-api/typescript",
      exportFromIndex: false,
    },
    {
      name: "@hey-api/sdk",
      instance: "OpencodeClient",
      exportFromIndex: false,
      auth: false,
      paramsStructure: "flat",
    },
    {
      name: "@hey-api/client-fetch",
      exportFromIndex: false,
      baseUrl: "http://localhost:4096",
    },
  ],
})

// Patch a @hey-api/openapi-ts codegen bug: SseFn incorrectly passes the
// endpoint's TError into the second generic of ServerSentEventsResult, which
// is the AsyncGenerator's TReturn slot. Iterator return values have nothing
// to do with HTTP errors, and any consumer that calls `.return()` or returns
// from a mock generator gets type-checked against the wrong shape. Drop the
// arg so TReturn defaults to void.
const sseTypesPath = "./src/v2/gen/client/types.gen.ts"
const sseTypesFile = Bun.file(sseTypesPath)
const sseTypesSource = await sseTypesFile.text()
const legacySseResult = "=> Promise<ServerSentEventsResult<TData, TError>>"
const fixedSseResult = "=> Promise<ServerSentEventsResult<TData>>"
if (sseTypesSource.includes(legacySseResult)) {
  await Bun.write(sseTypesPath, sseTypesSource.replace(legacySseResult, fixedSseResult))
} else if (!sseTypesSource.includes(fixedSseResult)) {
  throw new Error(`SseFn patch did not apply; @hey-api/openapi-ts output may have changed (${sseTypesPath})`)
}

await $`bun prettier --write src/gen`
await $`bun prettier --write src/v2`
await $`rm -rf dist`
await $`bun tsc`
await $`rm openapi.json`
