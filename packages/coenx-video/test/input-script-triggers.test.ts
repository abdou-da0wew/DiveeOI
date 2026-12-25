import { describe, expect, it } from "bun:test"
import { parseCoenxScript } from "../src/format/script"

describe("CoenxScript input event triggers", () => {
  it("parses keydown and keyup phases", () => {
    const result = parseCoenxScript(
      'export default { state: {}, events: [{ on: "key", key: "ArrowDown", phase: "up", actions: [{ type: "increment", key: "count", amount: 1 }] }] }',
    )
    expect(result.interactions[0]?.trigger).toEqual({ type: "key", key: "ArrowDown", phase: "up" })
  })

  it("parses wheel target, axis, and direction filters", () => {
    const result = parseCoenxScript(
      'export default { state: {}, events: [{ on: "wheel", target: "#timeline", axis: "x", direction: "right", actions: [{ type: "increment", key: "frame", amount: 1 }] }] }',
    )
    expect(result.interactions[0]?.trigger).toEqual({
      type: "wheel",
      targetId: "timeline",
      axis: "x",
      direction: "right",
    })
  })

  it("parses focus and blur scene events", () => {
    const result = parseCoenxScript(
      'export default { state: {}, events: [{ on: "focus", target: "#answer", actions: [{ type: "set", key: "focused", value: true }] }, { on: "blur", target: "#answer", actions: [{ type: "set", key: "focused", value: false }] }] }',
    )
    expect(result.interactions.map((entry) => entry.trigger)).toEqual([
      { type: "focus", targetId: "answer" },
      { type: "blur", targetId: "answer" },
    ])
  })

  it("rejects invalid key phases and wheel filters", () => {
    expect(() =>
      parseCoenxScript(
        'export default { state: {}, events: [{ on: "key", key: "A", phase: "press", actions: [{ type: "increment", key: "x", amount: 1 }] }] }',
      ),
    ).toThrow("key phase")
    expect(() =>
      parseCoenxScript(
        'export default { state: {}, events: [{ on: "wheel", axis: "z", actions: [{ type: "increment", key: "x", amount: 1 }] }] }',
      ),
    ).toThrow("wheel axis")
  })
})
