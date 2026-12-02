#!/usr/bin/env bun
// Await the pinned-manifest generation (cli.ts uses runFork, which exits early).
import { Effect } from "effect"
import { buildManifest } from "@diveeoi/learning/manifest"
import { writeFileSync, mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const outPath = resolve(here, "manifest.json")

const program = Effect.gen(function* () {
  const manifest = yield* buildManifest()
  const json = JSON.stringify(manifest, null, 2) + "\n"
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, json)
  console.log(`WROTE ${outPath}`)
  console.log(`repo=${manifest.repo} revision=${manifest.revision} files=${manifest.files.length} required=${manifest.files.filter((f) => f.required).length}`)
})

Effect.runPromise(program).then(
  () => process.exit(0),
  (e) => { console.error("FAILED:", String(e).slice(0, 500)); process.exit(1) },
)
