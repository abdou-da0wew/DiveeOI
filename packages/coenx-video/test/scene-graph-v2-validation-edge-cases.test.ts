import { describe, expect, it } from "bun:test"
import type { RectNode } from "../src/model/types"
import type { SceneV2, VideoCompositionV2 } from "../src/model/types-v2"
import { validateSceneGraphV2 } from "../src/model/scene-graph-v2"

function rect(id: string): RectNode {
  return { id, kind: "rect", x: 0, y: 0, width: 20, height: 20, fill: "#fff" }
}

function composition(scene: SceneV2): VideoCompositionV2 {
  return {
    version: 2,
    id: "v2-validation-edge-cases",
    title: "Validation edge cases",
    stage: { width: 320, height: 180, fps: 30 },
    scenes: [scene],
    prefabs: [],
  }
}

const address = (...path: string[]) => ({ sceneId: "main", path })

function physicsScene(mode: "dynamic" | "static" | "kinematic", collider: Record<string, unknown>): SceneV2 {
  return {
    id: "main",
    durationFrames: 30,
    nodes: [rect("body")],
    physics: {
      stageUnitsPerMeter: 100,
      fixedTimeStepSeconds: 1 / 60,
      bodies: [
        {
          id: "body-01",
          node: address("body"),
          mode,
          mass: 1,
          colliders: [collider as never],
        },
      ],
      joints: [],
    },
  }
}

describe("v2 physics and constraint validation edge cases", () => {
  it("allows two-sided segments on dynamic bodies but keeps chain colliders static-only", () => {
    const segment = {
      id: "segment",
      shape: "segment",
      pointA: [0, 0],
      pointB: [1, 0],
    }
    expect(validateSceneGraphV2(composition(physicsScene("dynamic", segment))).sceneCount).toBe(1)

    const chain = {
      id: "chain",
      shape: "chain",
      points: [
        [0, 0],
        [1, 0],
      ],
    }
    expect(() => validateSceneGraphV2(composition(physicsScene("dynamic", chain)))).toThrow(
      /chain colliders require a static body/,
    )
    expect(validateSceneGraphV2(composition(physicsScene("static", chain))).sceneCount).toBe(1)
  })

  it("rejects self-intersecting or excessively close chain segments", () => {
    const crossing = {
      id: "crossing",
      shape: "chain",
      points: [
        [0, 0],
        [2, 2],
        [0, 2],
        [2, 0],
      ],
    }
    expect(() => validateSceneGraphV2(composition(physicsScene("static", crossing)))).toThrow(
      /chain must not self-intersect/,
    )

    const close = {
      id: "close",
      shape: "chain",
      points: [
        [0, 0],
        [0.005, 0],
      ],
    }
    expect(() => validateSceneGraphV2(composition(physicsScene("static", close)))).toThrow(/at least 0.01 metres long/)

    const overlapping = {
      id: "overlapping",
      shape: "chain",
      points: [
        [0, 0],
        [2, 0],
        [3, 0],
        [1, 0],
      ],
    }
    expect(() => validateSceneGraphV2(composition(physicsScene("static", overlapping)))).toThrow(
      /chain must not self-intersect/,
    )
  })

  it("rejects a constraint that targets its own subject or has a cross-scene target", () => {
    const selfTarget: SceneV2 = {
      id: "main",
      durationFrames: 30,
      nodes: [rect("body")],
      constraints: [
        {
          id: "self-follow",
          kind: "follow",
          node: address("body"),
          target: { kind: "node", address: address("body") },
        },
      ],
    }
    expect(() => validateSceneGraphV2(composition(selfTarget))).toThrow(/cannot target itself/)

    const crossScene: SceneV2 = {
      ...selfTarget,
      constraints: [
        {
          id: "cross-follow",
          kind: "follow",
          node: address("body"),
          target: { kind: "node", address: { sceneId: "other", path: ["target"] } },
        },
      ],
    }
    expect(() => validateSceneGraphV2(composition(crossScene))).toThrow(/cross-scene node address/)
  })

  it("rejects dangling path-follow resources and non-normalized joint axes", () => {
    const missingPath: SceneV2 = {
      id: "main",
      durationFrames: 30,
      nodes: [rect("body")],
      constraints: [
        {
          id: "follow-path",
          kind: "path-follow",
          node: address("body"),
          pathId: "absent",
          progress: 0.5,
          orientation: "fixed",
        },
      ],
    }
    expect(() => validateSceneGraphV2(composition(missingPath))).toThrow(/missing path definition/)

    const invalidAxis: SceneV2 = {
      id: "main",
      durationFrames: 30,
      nodes: [rect("body"), rect("anchor")],
      physics: {
        stageUnitsPerMeter: 100,
        fixedTimeStepSeconds: 1 / 60,
        bodies: [
          {
            id: "one",
            node: address("body"),
            mode: "dynamic",
            mass: 1,
            colliders: [{ id: "a", shape: "circle", radius: 0.1 }],
          },
          {
            id: "two",
            node: address("anchor"),
            mode: "static",
            colliders: [{ id: "b", shape: "circle", radius: 0.1 }],
          },
        ],
        joints: [{ id: "slide", type: "prismatic", bodyA: "one", bodyB: "two", axis: [2, 0] }],
      },
    }
    expect(() => validateSceneGraphV2(composition(invalidAxis))).toThrow(/axis must be a normalized Vec2/)
  })

  it("requires 3D convex-hull vertices to span a non-zero volume", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 30,
      nodes: [{ id: "mesh", kind: "mesh3d", x: 0, y: 0, width: 10, height: 10, vertices: [[0, 0, 0]], triangles: [] }],
      physics3d: {
        worldUnitsPerMeter: 1,
        fixedTimeStepSeconds: 1 / 60,
        bodies: [
          {
            id: "body",
            node: address("mesh"),
            mode: "dynamic",
            mass: 1,
            colliders: [
              {
                id: "flat",
                shape: "convex-hull",
                vertices: [
                  [0, 0, 0],
                  [1, 0, 0],
                  [1, 1, 0],
                  [0, 1, 0],
                ],
              },
            ],
          },
        ],
        joints: [],
      },
    }
    expect(() => validateSceneGraphV2(composition(scene))).toThrow(/non-zero 3D volume/)
  })
})
