import { describe, expect, it } from "bun:test"
import { migrateCompositionToLatest, CompositionMigrationError } from "../src/model/migrate-composition-v2"

const fixtureUrl = new URL("./fixtures/v1/legacy-physics-demo.json", import.meta.url)

async function legacyFixture() {
  return JSON.parse(await Bun.file(fixtureUrl).text()) as Record<string, unknown>
}

describe("composition v1 to v2 normalization", () => {
  it("migrates frozen v1 content and maps legacy physics into explicit SI contracts", async () => {
    const input = await legacyFixture()
    const original = structuredClone(input)
    const migrated = migrateCompositionToLatest(input)

    expect(migrated.version).toBe(2)
    expect(migrated.prefabs).toEqual([])
    expect(migrated.scenes[0]!.nodes.map((node) => node.id)).toEqual(["ball", "cube"])
    expect(migrated.scenes[0]!.interactions?.[0]?.id).toBe("ball-click")
    expect(migrated.scenes[0]!.nodes[0]!.kind).toBe("rect")

    const physics = migrated.scenes[0]!.physics!
    expect(physics.stageUnitsPerMeter).toBe(100)
    expect(physics.fixedTimeStepSeconds).toBe(1 / 60)
    expect(physics.gravity).toEqual([0, -9.8])
    expect(physics.allowSleep).toBe(false)
    expect(physics.continuousCollision).toBe(false)
    expect(physics.bodies[0]).toMatchObject({
      id: "body-1",
      node: { sceneId: "main", path: ["ball"] },
      mode: "dynamic",
      position: [0.2, -0.3],
      rotation: 0,
      angularVelocity: 0,
      gravityScale: 1,
      fixedRotation: true,
      bullet: false,
      allowSleep: false,
      mass: 2,
      linearVelocity: [0, -1],
    })
    expect(physics.bodies[0]!.colliders[0]).toMatchObject({
      id: "collider-1",
      shape: "circle",
      radius: 0.2,
      restitution: 0.4,
    })

    const physics3d = migrated.scenes[0]!.physics3d!
    expect(physics3d.worldUnitsPerMeter).toBe(1)
    expect(physics3d.bounds).toEqual({ min: [-10, -10, -10], max: [10, 10, 10] })
    expect(physics3d.bodies[0]).toMatchObject({
      id: "body-1",
      node: { sceneId: "main", path: ["cube"] },
      mode: "dynamic",
      position: [1, 2, 3],
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 1, 0],
      gravityScale: 1,
      ccd: false,
      allowSleep: false,
    })
    expect(physics3d.bodies[0]!.colliders[0]).toMatchObject({
      shape: "cuboid",
      halfExtents: [1, 1, 1],
      friction: 0.5,
      restitution: 0.2,
    })
    expect(input).toEqual(original)
  })

  it("preserves the legacy fallback gravity and always-awake defaults when v1 omitted them", async () => {
    const input = await legacyFixture()
    const scene = (input.scenes as Array<Record<string, unknown>>)[0]!
    const physics = scene.physics as Record<string, unknown>
    delete physics.gravity

    const migrated = migrateCompositionToLatest(input)
    expect(migrated.scenes[0]!.physics!.gravity).toEqual([0, -9.8])
    expect(migrated.scenes[0]!.physics!.allowSleep).toBe(false)
    expect(migrated.scenes[0]!.physics!.continuousCollision).toBe(false)
  })

  it("is deterministic and does not mutate the source fixture", async () => {
    const input = await legacyFixture()
    const before = structuredClone(input)
    const first = migrateCompositionToLatest(input)
    const second = migrateCompositionToLatest(input)
    expect(second).toEqual(first)
    expect(input).toEqual(before)
  })

  it("validates current v2 documents without applying a second migration", () => {
    const input = {
      version: 2 as const,
      id: "already-v2",
      title: "Already v2",
      stage: { width: 640, height: 360, fps: 30 },
      scenes: [{ id: "main", durationFrames: 1, nodes: [] }],
      prefabs: [],
    }
    const normalized = migrateCompositionToLatest(input)
    expect(normalized).toEqual(input)
    expect(normalized).not.toBe(input)
  })

  it("rejects missing, malformed and unsupported version discriminators", () => {
    expect(() => migrateCompositionToLatest({ id: "missing" })).toThrow(CompositionMigrationError)
    expect(() => migrateCompositionToLatest({ version: "1" })).toThrow(/integer number/)
    expect(() => migrateCompositionToLatest({ version: 1.5 })).toThrow(/integer number/)
    expect(() => migrateCompositionToLatest({ version: 0 })).toThrow(/unsupported composition version 0/)
    expect(() => migrateCompositionToLatest({ version: 3 })).toThrow(/supported versions: 1, 2/)
  })

  it("rejects malformed v1 and v2 schemas with distinct error codes", () => {
    try {
      migrateCompositionToLatest({ version: 1, id: "broken", title: "Broken", stage: {}, scenes: [] })
      throw new Error("expected v1 rejection")
    } catch (error) {
      expect(error).toBeInstanceOf(CompositionMigrationError)
      expect((error as CompositionMigrationError).code).toBe("invalid-v1")
    }

    try {
      migrateCompositionToLatest({ version: 2, id: "broken", title: "Broken", stage: {}, scenes: [], prefabs: [] })
      throw new Error("expected v2 rejection")
    } catch (error) {
      expect(error).toBeInstanceOf(CompositionMigrationError)
      expect((error as CompositionMigrationError).code).toBe("invalid-v2")
    }
  })
})
