import { describe, expect, it } from "bun:test"
import type { RectNode } from "../src/model/types"
import type {
  GroupNodeV2,
  PrefabDefinitionV2,
  PrefabInstanceNodeV2,
  SceneGraphNodeV2,
  SceneV2,
  VideoCompositionV2,
} from "../src/model/types-v2"
import { nodeAddressKey, resolveSceneGraphV2, validateSceneGraphV2 } from "../src/model/scene-graph-v2"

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

describe("v2 hierarchical scene graph", () => {
  it("validates nested groups with sibling-scoped IDs and stable path addresses", () => {
    const scene: SceneV2 = {
      id: "main",
      durationFrames: 60,
      nodes: [group("outer", [group("inner", [rect("shape")], { x: 12, rotation: 15 })], { x: 40, y: 20 })],
    }
    expect(validateSceneGraphV2(composition([scene]))).toEqual({ prefabCount: 0, sceneCount: 1 })
    const resolved = resolveSceneGraphV2(scene, [])
    expect(resolved).toHaveLength(1)
    expect(resolved[0]?.kind).toBe("group")
    if (resolved[0]?.kind !== "group" || resolved[0].children[0]?.kind !== "group")
      throw new Error("Expected nested groups")
    const leaf = resolved[0].children[0].children[0]
    expect(leaf?.kind).toBe("visual")
    if (leaf?.kind !== "visual") throw new Error("Expected a visual leaf")
    expect(leaf.address).toEqual({ sceneId: "main", path: ["outer", "inner", "shape"] })
    expect(leaf.node.id).toBe("outer/inner/shape")
    expect(nodeAddressKey(leaf.address)).toBe("outer/inner/shape")
    expect(leaf.node.x).toBe(2)
  })

  it("expands reusable prefab instances with typed parameters and isolated stable IDs", () => {
    const prefab: PrefabDefinitionV2 = {
      id: "card",
      schemaVersion: 1,
      resources: {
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
        clipPaths: [{ id: "local-clip", pathId: "clip-shape" }],
      },
      nodes: [
        group("content", [
          { ...rect("surface"), clipPathId: "local-clip" },
          { ...rect("label"), kind: "rect" },
        ]),
      ],
      parameters: [{ id: "accent", type: "string", defaultValue: "#0af" }],
      bindings: [{ parameterId: "accent", targetPath: ["content", "surface"], property: "fill" }],
    }
    const first: PrefabInstanceNodeV2 = {
      id: "first-card",
      kind: "prefab-instance",
      prefabId: "card",
      parameters: { accent: "#f00" },
      transform: { x: 12 },
    }
    const second: PrefabInstanceNodeV2 = {
      id: "second-card",
      kind: "prefab-instance",
      prefabId: "card",
      parameters: {},
    }
    const scene: SceneV2 = { id: "main", durationFrames: 60, nodes: [first, second] }
    expect(validateSceneGraphV2(composition([scene], [prefab])).prefabCount).toBe(1)
    const resolved = resolveSceneGraphV2(scene, [prefab])
    expect(resolved).toHaveLength(2)
    expect(resolved[0]?.kind === "group" ? resolved[0].resources?.clipPaths?.[0]?.id : undefined).toBe("local-clip")
    const firstSurface =
      resolved[0]?.kind === "group"
        ? resolved[0].children[0]?.kind === "group"
          ? resolved[0].children[0].children[0]
          : undefined
        : undefined
    const secondSurface =
      resolved[1]?.kind === "group"
        ? resolved[1].children[0]?.kind === "group"
          ? resolved[1].children[0].children[0]
          : undefined
        : undefined
    expect(firstSurface?.kind).toBe("visual")
    expect(secondSurface?.kind).toBe("visual")
    if (firstSurface?.kind !== "visual" || secondSurface?.kind !== "visual") throw new Error("Expected prefab visuals")
    expect(firstSurface.node.kind).toBe("rect")
    expect(secondSurface.node.kind).toBe("rect")
    if (firstSurface.node.kind !== "rect" || secondSurface.node.kind !== "rect")
      throw new Error("Expected rectangle instances")
    expect(firstSurface.node.fill).toBe("#f00")
    expect(secondSurface.node.fill).toBe("#0af")
    expect(firstSurface.node.id).toBe("first-card/content/surface")
    expect(secondSurface.node.id).toBe("second-card/content/surface")
    expect(firstSurface.node.id).not.toBe(secondSurface.node.id)
    expect(prefab.nodes[0]?.kind).toBe("group")
    if (prefab.nodes[0]?.kind !== "group") throw new Error("Expected original prefab group")
    const originalSurface = prefab.nodes[0].children[0]
    expect(originalSurface?.kind).toBe("rect")
    if (!originalSurface || originalSurface.kind !== "rect") throw new Error("Expected original rectangle")
    expect(originalSurface.fill).toBe("#f00")
  })

  it("rejects cycles, missing definitions, invalid binding targets and duplicate sibling IDs", () => {
    const a: PrefabDefinitionV2 = {
      id: "a",
      schemaVersion: 1,
      nodes: [{ id: "to-b", kind: "prefab-instance", prefabId: "b", parameters: {} }],
      parameters: [],
      bindings: [],
    }
    const b: PrefabDefinitionV2 = {
      id: "b",
      schemaVersion: 1,
      nodes: [{ id: "to-a", kind: "prefab-instance", prefabId: "a", parameters: {} }],
      parameters: [],
      bindings: [],
    }
    const cycle = composition([{ id: "main", durationFrames: 30, nodes: [] }], [a, b])
    expect(() => validateSceneGraphV2(cycle)).toThrow("prefab dependency cycle")

    const missing = composition([
      {
        id: "main",
        durationFrames: 30,
        nodes: [{ id: "missing", kind: "prefab-instance", prefabId: "unknown", parameters: {} }],
      },
    ])
    expect(() => validateSceneGraphV2(missing)).toThrow("references missing prefab")

    const duplicate = composition([{ id: "main", durationFrames: 30, nodes: [rect("same"), rect("same")] }])
    expect(() => validateSceneGraphV2(duplicate)).toThrow("duplicate sibling id")

    const invalidBinding: PrefabDefinitionV2 = {
      id: "bad-binding",
      schemaVersion: 1,
      nodes: [rect("label")],
      parameters: [{ id: "title", type: "string", defaultValue: "Card" }],
      bindings: [{ parameterId: "title", targetPath: ["unknown"], property: "text" }],
    }
    expect(() =>
      validateSceneGraphV2(composition([{ id: "main", durationFrames: 30, nodes: [] }], [invalidBinding])),
    ).toThrow("binding target unknown is not a visual node path")

    const typedPrefab: PrefabDefinitionV2 = {
      id: "typed-card",
      schemaVersion: 1,
      nodes: [rect("label")],
      parameters: [{ id: "title", type: "string", defaultValue: "Default" }],
      bindings: [{ parameterId: "title", targetPath: ["label"], property: "text" }],
    }
    const invalidInstance: PrefabInstanceNodeV2 = {
      id: "typed-instance",
      kind: "prefab-instance",
      prefabId: "typed-card",
      parameters: { title: 42 },
    }
    expect(() =>
      validateSceneGraphV2(composition([{ id: "main", durationFrames: 30, nodes: [invalidInstance] }], [typedPrefab])),
    ).toThrow("parameter title must be string")

    const nestedChild: PrefabDefinitionV2 = {
      id: "nested-child",
      schemaVersion: 1,
      nodes: [rect("child-surface")],
      parameters: [{ id: "count", type: "number", defaultValue: 1 }],
      bindings: [],
    }
    const nestedParent: PrefabDefinitionV2 = {
      id: "nested-parent",
      schemaVersion: 1,
      nodes: [
        { id: "nested-instance", kind: "prefab-instance", prefabId: "nested-child", parameters: { count: "bad" } },
      ],
      parameters: [],
      bindings: [],
    }
    expect(() =>
      validateSceneGraphV2(composition([{ id: "main", durationFrames: 30, nodes: [] }], [nestedChild, nestedParent])),
    ).toThrow("prefab nested-parent/nested-instance parameter count must be number")

    const unsupported = { id: "alien", kind: "unknown-node" } as unknown as SceneGraphNodeV2
    expect(() => validateSceneGraphV2(composition([{ id: "main", durationFrames: 30, nodes: [unsupported] }]))).toThrow(
      "unsupported node kind",
    )
  })
})
