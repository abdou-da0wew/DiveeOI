import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { describe, expect, it } from "bun:test"
import { createPhysicsFixtures } from "../../benchmarks/physics/fixtures"
import type { PhysicsFixture, PhysicsFixtureManifest } from "../../benchmarks/physics/fixture-types"
import { validatePhysicsFixtures } from "../../benchmarks/physics/validate"

const root = path.resolve(import.meta.dir, "../fixtures/physics/v1")

async function readCorpus() {
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8")) as PhysicsFixtureManifest
  const fixtures = await Promise.all(
    manifest.scenarios.map(
      async (entry) => JSON.parse(await readFile(path.join(root, `${entry.id}.json`), "utf8")) as PhysicsFixture,
    ),
  )
  return { manifest, fixtures }
}

describe("physics benchmark fixture corpus v1", () => {
  it("is valid, engine-agnostic, and deterministic to regenerate", async () => {
    const { manifest, fixtures } = await readCorpus()
    const generated = createPhysicsFixtures()
    validatePhysicsFixtures(fixtures)
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.scenarioCount).toBe(generated.length)
    expect(fixtures.map((fixture) => fixture.id)).toEqual(generated.map((fixture) => fixture.id))

    for (let index = 0; index < generated.length; index++) {
      const expected = `${JSON.stringify(generated[index], null, 2)}\n`
      const stored = `${JSON.stringify(fixtures[index], null, 2)}\n`
      expect(stored).toBe(expected)
      const digest = createHash("sha256").update(stored).digest("hex")
      expect(manifest.scenarios[index].sha256).toBe(digest)
    }
  })

  it("covers increasing body counts and deliberately dense collisions", async () => {
    const { fixtures } = await readCorpus()
    const bodyCounts = fixtures
      .filter((fixture) => fixture.category === "body-count")
      .map((fixture) => fixture.bodies.length)
    expect(bodyCounts).toEqual([16, 64, 256, 512])
    const dense = fixtures.find((fixture) => fixture.id === "collision-dense-128")!
    expect(dense.bodies).toHaveLength(128)
    expect(new Set(dense.bodies.map((body) => body.shape))).toEqual(new Set(["box", "circle"]))
    expect(dense.gravity).toEqual([0, 180])
  })

  it("includes validated distance and revolute joint topologies", async () => {
    const { fixtures } = await readCorpus()
    const jointFixtures = fixtures.filter((fixture) => fixture.category === "joints")
    expect(jointFixtures.map((fixture) => fixture.joints.length)).toEqual([16, 8])
    expect(jointFixtures[0].joints.every((joint) => joint.type === "distance")).toBe(true)
    expect(jointFixtures[1].joints.every((joint) => joint.type === "revolute")).toBe(true)
    for (const fixture of jointFixtures) {
      const ids = new Set(fixture.bodies.map((body) => body.id))
      expect(fixture.joints.every((joint) => ids.has(joint.bodyA) && ids.has(joint.bodyB))).toBe(true)
    }
  })

  it("defines seeded input logs and start-through-end snapshot checkpoints", async () => {
    const { fixtures } = await readCorpus()
    const fixture = fixtures.find((item) => item.category === "snapshot-replay")!
    expect(fixture.bodies).toHaveLength(12)
    expect(fixture.inputLog.map((event) => event.step)).toEqual([30, 90, 150])
    expect(fixture.snapshots.map((snapshot) => snapshot.completedSteps)).toEqual([0, 60, 120, 180, 240])
  })

  it("rejects invalid references instead of silently omitting constraints", () => {
    const fixture = createPhysicsFixtures().find((item) => item.category === "joints")!
    const invalid = structuredClone(fixture)
    invalid.joints[0].bodyB = "missing-body"
    expect(() => validatePhysicsFixtures([invalid])).toThrow("joint body references are invalid")
  })
})
