import { describe, expect, it } from "bun:test"
import { orderSceneConstraintsV2 } from "../src/model/constraint-order-v2"
import { validateSceneGraphV2 } from "../src/model/scene-graph-v2"
import type { SceneV2, VideoCompositionV2 } from "../src/model/types-v2"

const address = (sceneId: string, id: string) => ({ sceneId, path: [id] })

function scene(constraints: NonNullable<SceneV2["constraints"]>): SceneV2 {
  return {
    id: "main",
    durationFrames: 60,
    nodes: ["a", "b", "c"].map((id) => ({
      kind: "rect" as const,
      id,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    })),
    constraints,
  }
}

function composition(input: SceneV2): VideoCompositionV2 {
  return {
    version: 2,
    id: "constraint-order",
    title: "Constraint order",
    stage: { width: 640, height: 360, fps: 30 },
    scenes: [input],
    prefabs: [],
  }
}

describe("constraint dependency ordering v2", () => {
  it("orders node dependencies before dependants with stable priority and ID tie-breaks", () => {
    const input = scene([
      {
        id: "a-follows-b",
        kind: "follow",
        node: address("main", "a"),
        target: { kind: "node", address: address("main", "b") },
      },
      {
        id: "b-follows-c",
        kind: "follow",
        node: address("main", "b"),
        target: { kind: "node", address: address("main", "c") },
      },
      {
        id: "c-pin",
        kind: "pin",
        node: address("main", "c"),
        anchor: [0, 0],
      },
    ])
    expect(orderSceneConstraintsV2(input).map((item) => item.id)).toEqual(["c-pin", "b-follows-c", "a-follows-b"])
  })

  it("orders constraints on one subject by descending priority then ID", () => {
    const input = scene([
      { id: "low", kind: "pin", node: address("main", "a"), anchor: [0, 0], priority: 1 },
      { id: "z-high", kind: "pin", node: address("main", "a"), anchor: [1, 1], priority: 10 },
      { id: "a-high", kind: "pin", node: address("main", "a"), anchor: [2, 2], priority: 10 },
    ])
    expect(orderSceneConstraintsV2(input).map((item) => item.id)).toEqual(["a-high", "z-high", "low"])
  })

  it("rejects dependency cycles at the scene validation boundary", () => {
    const input = scene([
      {
        id: "a-follows-b",
        kind: "follow",
        node: address("main", "a"),
        target: { kind: "node", address: address("main", "b") },
      },
      {
        id: "b-follows-a",
        kind: "follow",
        node: address("main", "b"),
        target: { kind: "node", address: address("main", "a") },
      },
    ])
    expect(() => validateSceneGraphV2(composition(input))).toThrow(/constraint dependency cycle/)
  })
})
