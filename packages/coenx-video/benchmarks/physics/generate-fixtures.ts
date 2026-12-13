import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createPhysicsFixtures } from "./fixtures"
import type { PhysicsFixtureManifest } from "./fixture-types"
import { validatePhysicsFixtures } from "./validate"

const root = path.resolve(fileURLToPath(new URL("../../test/fixtures/physics/v1/", import.meta.url)))
const check = process.argv.includes("--check")
const fixtures = createPhysicsFixtures()
validatePhysicsFixtures(fixtures)

const manifest: PhysicsFixtureManifest = {
  schemaVersion: 1,
  generator: "@diveeoi/coenx-video/benchmarks/physics/generate-fixtures.ts",
  scenarioCount: fixtures.length,
  scenarios: fixtures.map((fixture) => {
    const content = `${JSON.stringify(fixture, null, 2)}\n`
    return {
      id: fixture.id,
      category: fixture.category,
      bodyCount: fixture.bodies.length,
      jointCount: fixture.joints.length,
      sha256: createHash("sha256").update(content).digest("hex"),
    }
  }),
}

await mkdir(root, { recursive: true })
let stale: string[] = []
for (const fixture of fixtures) {
  const destination = path.join(root, `${fixture.id}.json`)
  const content = `${JSON.stringify(fixture, null, 2)}\n`
  if (check) {
    try {
      if ((await readFile(destination, "utf8")) !== content) stale.push(path.basename(destination))
    } catch {
      stale.push(path.basename(destination))
    }
  } else {
    await writeFile(destination, content)
  }
}
const manifestPath = path.join(root, "manifest.json")
const manifestContent = `${JSON.stringify(manifest, null, 2)}\n`
if (check) {
  try {
    if ((await readFile(manifestPath, "utf8")) !== manifestContent) stale.push("manifest.json")
  } catch {
    stale.push("manifest.json")
  }
  if (stale.length) throw new Error(`Physics fixture corpus is stale: ${stale.join(", ")}`)
  console.log(`Physics fixture corpus verified: ${fixtures.length} scenarios`)
} else {
  await writeFile(manifestPath, manifestContent)
  console.log(`Generated ${fixtures.length} physics fixtures at ${root}`)
}
