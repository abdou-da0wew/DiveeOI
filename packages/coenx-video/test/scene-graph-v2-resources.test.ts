import { describe, expect, it } from "bun:test"
import type { RectNode } from "../src/model/types"
import type { GroupNodeV2, PrefabDefinitionV2, SceneV2, VideoCompositionV2 } from "../src/model/types-v2"
import { resolveSceneGraphV2, validateSceneGraphV2 } from "../src/model/scene-graph-v2"

function rect(id: string, text?: string): RectNode {
  return { id, kind: "rect", x: 2, y: 3, width: 20, height: 10, fill: text ?? "#f00" }
}

function composition(scenes: SceneV2[], prefabs: PrefabDefinitionV2[] = []): VideoCompositionV2 {
  return {
    version: 2,
    id: "scene-graph-v2-test",
    title: "Scene graph v2",
    stage: { width: 320, height: 180, fps: 30 },
    scenes,
    prefabs,
  }
}

function group(id: string, children: GroupNodeV2["children"], transform?: GroupNodeV2["transform"]): GroupNodeV2 {
  return { id, kind: "group", children, ...(transform ? { transform } : {}) }
}

describe("v2 hierarchical scene graph resources", () => {
  it("validates scene and prefab resource scopes through nested group wrappers", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [group("clipped", [rect("surface")])],
      pathDefinitions: [
        {
          id: "clip-shape",
          width: 20,
          height: 10,
          commands: [
            { type: "moveTo", point: [0, 0] },
            { type: "lineTo", point: [20, 10] },
          ],
        },
      ],
      clipPaths: [{ id: "clip", pathId: "clip-shape" }],
    }
    const root = scene.nodes[0]
    if (root?.kind !== "group") throw new Error("Expected group root")
    root.clipPathId = "clip"
    expect(validateSceneGraphV2(composition([scene])).sceneCount).toBe(1)

    root.clipPathId = "missing"
    expect(() => validateSceneGraphV2(composition([scene]))).toThrow(/missing clip path/)
  })

  it("rejects malformed prefab resource payloads instead of accepting dangling references", () => {
    const prefab: PrefabDefinitionV2 = {
      id: "card",
      schemaVersion: 1,
      resources: {
        pathDefinitions: [
          {
            id: "clip-shape",
            width: 20,
            height: 10,
            commands: [{ type: "lineTo", point: [20, 10] }],
          },
        ],
      },
      nodes: [group("content", [{ ...rect("surface"), clipPathId: "missing" }])],
      parameters: [],
      bindings: [],
    }
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [{ id: "card-instance", kind: "prefab-instance", prefabId: "card", parameters: {} }],
    }
    expect(() => validateSceneGraphV2(composition([scene], [prefab]))).toThrow(
      /must begin with moveTo|missing clip path/,
    )
  })

  it("validates bounded group and prefab-instance effect chains", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [
        {
          ...group("effect-group", [rect("surface")]),
          effects: [{ type: "blur", radius: 1000 }],
        },
      ],
    }
    expect(() => validateSceneGraphV2(composition([scene]))).toThrow(/blur radius must be between/)

    const valid: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [
        {
          id: "effect-instance",
          kind: "prefab-instance",
          prefabId: "card",
          parameters: {},
          effects: [{ type: "drop-shadow", dx: 2, dy: 2, radius: 8 }],
        },
      ],
    }
    const prefab: PrefabDefinitionV2 = {
      id: "card",
      schemaVersion: 1,
      nodes: [rect("surface")],
      parameters: [],
      bindings: [],
    }
    expect(validateSceneGraphV2(composition([valid], [prefab])).prefabCount).toBe(1)
  })

  it("rejects malformed mask collections without throwing an untyped runtime error", () => {
    const prefab = {
      id: "malformed-mask",
      schemaVersion: 1,
      resources: {
        masks: [{ id: "mask", width: 32, height: 32, shapes: "not-an-array" }],
      },
      nodes: [rect("surface")],
      parameters: [],
      bindings: [],
    } as unknown as PrefabDefinitionV2
    expect(() => validateSceneGraphV2(composition([{ id: "main", durationFrames: 30, nodes: [] }], [prefab]))).toThrow(
      /shapes must be an array/,
    )
  })

  it("returns a detached resolved tree without aliasing scene or prefab objects", () => {
    const prefab: PrefabDefinitionV2 = {
      id: "card",
      schemaVersion: 1,
      nodes: [group("content", [rect("surface")])],
      parameters: [],
      bindings: [],
    }
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [
        group("shell", [rect("background")], { x: 4 }),
        { id: "card-instance", kind: "prefab-instance", prefabId: "card", parameters: {} },
      ],
    }
    const resolved = resolveSceneGraphV2(scene, [prefab])
    const shell = resolved[0]
    if (shell?.kind !== "group") throw new Error("Expected a group")
    shell.transform!.x = 99
    const instance = resolved[1]
    if (instance?.kind !== "group") throw new Error("Expected a prefab group")
    instance.children[0]!.address.path[0] = "mutated"

    const sourceShell = scene.nodes[0]
    if (sourceShell?.kind !== "group") throw new Error("Expected source group")
    expect(sourceShell.transform?.x).toBe(4)
    expect(prefab.nodes[0]?.kind).toBe("group")
    if (prefab.nodes[0]?.kind !== "group") throw new Error("Expected prefab group")
    expect(prefab.nodes[0].id).toBe("content")
    expect(prefab.nodes[0].children[0]?.id).toBe("surface")
  })
})
