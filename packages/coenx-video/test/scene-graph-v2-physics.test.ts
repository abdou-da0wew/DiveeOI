import { describe, expect, it } from "bun:test"
import type { Mesh3DNode, RectNode } from "../src/model/types"
import type { GroupNodeV2, PrefabDefinitionV2, SceneV2, VideoCompositionV2 } from "../src/model/types-v2"
import { validateSceneGraphV2 } from "../src/model/scene-graph-v2"

function rect(id: string): RectNode {
  return { id, kind: "rect", x: 0, y: 0, width: 40, height: 20, fill: "#fff" }
}

function mesh(id: string): Mesh3DNode {
  return {
    id,
    kind: "mesh3d",
    x: 0,
    y: 0,
    width: 40,
    height: 20,
    vertices: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ],
    triangles: [[0, 1, 2]],
  }
}

function group(id: string, children: GroupNodeV2["children"]): GroupNodeV2 {
  return { id, kind: "group", children }
}

function composition(scene: SceneV2, prefabs: PrefabDefinitionV2[] = []): VideoCompositionV2 {
  return {
    version: 2,
    id: "physics-v2-test",
    title: "Physics v2",
    stage: { width: 640, height: 360, fps: 30 },
    scenes: [scene],
    prefabs,
  }
}

const address = (sceneId: string, ...path: string[]) => ({ sceneId, path })

describe("v2 constraints and rigid-body bindings", () => {
  it("validates nested scene addresses, typed constraints, 2D bodies and Box2D joint data", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 120,
      nodes: [group("rig", [rect("ball"), rect("floor")])],
      pathDefinitions: [
        {
          id: "motion",
          width: 100,
          height: 100,
          commands: [
            { type: "moveTo", point: [0, 0] },
            { type: "lineTo", point: [100, 100] },
          ],
        },
      ],
      constraints: [
        {
          id: "align-ball",
          kind: "align",
          node: address("main", "rig", "ball"),
          target: { kind: "node", address: address("main", "rig", "floor") },
          axis: "x",
          alignment: "center",
        },
        {
          id: "follow-path",
          kind: "path-follow",
          node: address("main", "rig", "ball"),
          pathId: "motion",
          progress: 0.5,
          orientation: "tangent",
        },
        {
          id: "layout-rig",
          kind: "layout",
          group: address("main", "rig"),
          mode: "row",
          gap: 8,
        },
      ],
      physics: {
        stageUnitsPerMeter: 100,
        gravity: [0, -9.81],
        fixedTimeStepSeconds: 1 / 60,
        velocityIterations: 8,
        positionIterations: 3,
        substeps: 1,
        bodies: [
          {
            id: "ball-body",
            node: address("main", "rig", "ball"),
            mode: "dynamic",
            mass: 2,
            linearVelocity: [0, 0],
            colliders: [{ id: "ball-shape", shape: "circle", radius: 12, restitution: 0.4 }],
          },
          {
            id: "floor-body",
            node: address("main", "rig", "floor"),
            mode: "static",
            colliders: [{ id: "floor-shape", shape: "box", halfExtents: [80, 8] }],
          },
        ],
        joints: [
          {
            id: "ball-floor-distance",
            type: "distance",
            bodyA: "ball-body",
            bodyB: "floor-body",
            restLength: 42,
            minLength: 36,
            maxLength: 48,
            frequencyHz: 4,
            dampingRatio: 0.2,
          },
        ],
      },
    }
    expect(validateSceneGraphV2(composition(scene))).toEqual({ prefabCount: 0, sceneCount: 1 })
  })

  it("resolves body addresses inside prefab instances without requiring global IDs", () => {
    const prefab: PrefabDefinitionV2 = {
      id: "orb",
      schemaVersion: 1,
      nodes: [group("contents", [rect("surface")])],
      parameters: [],
      bindings: [],
    }
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [{ id: "first", kind: "prefab-instance", prefabId: "orb", parameters: {} }],
      physics: {
        stageUnitsPerMeter: 100,
        fixedTimeStepSeconds: 1 / 60,
        bodies: [
          {
            id: "orb-body",
            node: address("main", "first", "contents", "surface"),
            mode: "dynamic",
            mass: 1,
            colliders: [{ id: "orb-circle", shape: "circle", radius: 10 }],
          },
        ],
        joints: [],
      },
    }
    expect(validateSceneGraphV2(composition(scene, [prefab])).sceneCount).toBe(1)
  })

  it("rejects cross-scene and missing node addresses and dangling joint body IDs", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [rect("ball")],
      physics: {
        stageUnitsPerMeter: 100,
        fixedTimeStepSeconds: 1 / 60,
        bodies: [
          {
            id: "ball-body",
            node: address("other-scene", "ball"),
            mode: "dynamic",
            mass: 1,
            colliders: [{ id: "ball-circle", shape: "circle", radius: 8 }],
          },
        ],
        joints: [
          {
            id: "bad-joint",
            type: "distance",
            bodyA: "ball-body",
            bodyB: "not-present",
            restLength: 10,
          },
        ],
      },
    }
    expect(() => validateSceneGraphV2(composition(scene))).toThrow(/cross-scene node address|missing bodyB/)
  })

  it("rejects non-convex polygons, dynamic chain colliders, and invalid collision filters", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [rect("body")],
      physics: {
        stageUnitsPerMeter: 100,
        fixedTimeStepSeconds: 1 / 60,
        bodies: [
          {
            id: "dynamic-body",
            node: address("main", "body"),
            mode: "dynamic",
            mass: 1,
            colliders: [
              {
                id: "concave",
                shape: "polygon",
                vertices: [
                  [0, 0],
                  [4, 0],
                  [2, 1],
                  [4, 4],
                  [0, 4],
                ],
              },
              {
                id: "chain",
                shape: "chain",
                points: [
                  [0, 0],
                  [10, 0],
                ],
                sensor: true,
                filter: { categoryBits: 70_000 },
              },
            ],
          },
        ],
        joints: [],
      },
    }
    expect(() => validateSceneGraphV2(composition(scene))).toThrow(
      /polygon must be convex|chain colliders require a static body|categoryBits/,
    )
  })

  it("validates designed-for-now 3D collider and joint contracts against mesh nodes", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [group("assembly", [mesh("sphere"), mesh("anchor")])],
      physics3d: {
        gravity: [0, -9.81, 0],
        worldUnitsPerMeter: 1,
        fixedTimeStepSeconds: 1 / 60,
        substeps: 2,
        bodies: [
          {
            id: "sphere-body",
            node: address("main", "assembly", "sphere"),
            mode: "dynamic",
            mass: 3,
            colliders: [{ id: "sphere-shape", shape: "sphere", radius: 1 }],
          },
          {
            id: "anchor-body",
            node: address("main", "assembly", "anchor"),
            mode: "static",
            colliders: [{ id: "anchor-shape", shape: "cuboid", halfExtents: [1, 1, 1] }],
          },
        ],
        joints: [
          {
            id: "fixed-connection",
            type: "fixed",
            bodyA: "sphere-body",
            bodyB: "anchor-body",
          },
        ],
      },
    }
    expect(validateSceneGraphV2(composition(scene)).sceneCount).toBe(1)
  })

  it("rejects a 3D physics binding on a non-mesh visual node", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [rect("not-a-mesh")],
      physics3d: {
        worldUnitsPerMeter: 1,
        fixedTimeStepSeconds: 1 / 60,
        bodies: [
          {
            id: "body",
            node: address("main", "not-a-mesh"),
            mode: "dynamic",
            mass: 1,
            colliders: [{ id: "shape", shape: "sphere", radius: 1 }],
          },
        ],
        joints: [],
      },
    }
    expect(() => validateSceneGraphV2(composition(scene))).toThrow(/must attach to a mesh3d node/)
  })
})
