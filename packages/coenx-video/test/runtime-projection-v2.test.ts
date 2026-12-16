import { describe, expect, it } from "bun:test"
import { migrateCompositionToLatest } from "../src/model/migrate-composition-v2"
import { UnsupportedV2RuntimeFeatureError, toLegacyRuntimeComposition } from "../src/model/to-legacy-runtime-v1"

const fixtureUrl = new URL("./fixtures/v1/legacy-physics-demo.json", import.meta.url)

async function migratedFixture() {
  const input = JSON.parse(await Bun.file(fixtureUrl).text()) as unknown
  return migrateCompositionToLatest(input)
}

describe("v2 to current runtime compatibility projection", () => {
  it("restores the complete supported v1 fixture after migration and guarded projection", async () => {
    const original = JSON.parse(await Bun.file(fixtureUrl).text())
    const expected = structuredClone(original)
    expected.prefabs = []
    for (const scene of expected.scenes) {
      for (const body of [...(scene.physics?.bodies ?? []), ...(scene.physics3d?.bodies ?? [])]) {
        body.isStatic ??= false
      }
    }
    const normalized = migrateCompositionToLatest(original)
    expect(toLegacyRuntimeComposition(normalized)).toEqual(expected)
  })

  it("round-trips legacy flat visual and basic physics semantics for the current runtime", async () => {
    const normalized = await migratedFixture()
    const projected = toLegacyRuntimeComposition(normalized)

    expect(projected.version).toBe(1)
    expect(projected.scenes[0]!.nodes.map((node) => node.id)).toEqual(["ball", "cube"])
    expect(projected.scenes[0]!.physics).toMatchObject({
      gravity: [0, 980],
      bodies: [
        {
          nodeId: "ball",
          position: [20, 30],
          mass: 2,
          velocity: [0, 100],
          size: [40, 40],
          collider: "circle",
          restitution: 0.4,
          isStatic: false,
        },
      ],
    })
    expect(projected.scenes[0]!.physics3d).toMatchObject({
      gravity: [0, -9.81, 0],
      substeps: 2,
      bounds: { min: [-10, -10, -10], max: [10, 10, 10] },
      bodies: [
        {
          nodeId: "cube",
          position: [1, 2, 3],
          velocity: [0, 0, 0],
          size: [2, 2, 2],
          collider: "aabb",
          restitution: 0.2,
          friction: 0.5,
          isStatic: false,
        },
      ],
    })
  })

  it("rejects unsupported zero gravity scale and sleep defaults instead of dropping them", async () => {
    const withZeroGravity = await migratedFixture()
    withZeroGravity.scenes[0]!.physics!.bodies[0]!.gravityScale = 0
    expect(() => toLegacyRuntimeComposition(withZeroGravity)).toThrow(UnsupportedV2RuntimeFeatureError)

    const withSleep = await migratedFixture()
    withSleep.scenes[0]!.physics!.allowSleep = true
    expect(() => toLegacyRuntimeComposition(withSleep)).toThrow(/body sleeping/)

    const withRotatingBox = await migratedFixture()
    withRotatingBox.scenes[0]!.physics!.bodies[0]!.fixedRotation = false
    expect(() => toLegacyRuntimeComposition(withRotatingBox)).toThrow(UnsupportedV2RuntimeFeatureError)
  })

  it("rejects v2-only groups and constraints rather than silently dropping them", async () => {
    const base = await migratedFixture()
    const withGroup = structuredClone(base)
    withGroup.scenes[0]!.nodes = [
      {
        kind: "group",
        id: "group",
        children: [],
      },
    ]
    expect(() => toLegacyRuntimeComposition(withGroup)).toThrow(UnsupportedV2RuntimeFeatureError)
    expect(() => toLegacyRuntimeComposition(withGroup)).toThrow(/Phase 4/)

    const withConstraint = structuredClone(base)
    withConstraint.scenes[0]!.constraints = [
      {
        id: "pin-ball",
        kind: "pin",
        node: { sceneId: "main", path: ["ball"] },
        anchor: [0, 0],
      },
    ]
    expect(() => toLegacyRuntimeComposition(withConstraint)).toThrow(/Phase 5/)
  })
})
