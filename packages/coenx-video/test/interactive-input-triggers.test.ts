import { describe, expect, it } from "bun:test"
import { InteractiveEngine } from "../src/interactive/engine"
import type { VideoComposition } from "../src/model/types"

const composition: VideoComposition = {
  version: 1,
  id: "input-trigger-contract",
  title: "Input trigger contract",
  stage: { width: 320, height: 180, fps: 30 },
  initialState: { keyDown: 0, keyUp: 0, wheelUp: 0, wheelRight: 0, dragCancelled: 0, focused: 0, blurred: 0 },
  scenes: [
    {
      id: "main",
      durationFrames: 30,
      nodes: [{ id: "submit", kind: "button", x: 160, y: 90, width: 100, height: 40, text: "Submit" }],
      interactions: [
        {
          id: "key-down",
          trigger: { type: "key", key: "ArrowRight", phase: "down" },
          actions: [{ type: "increment", key: "keyDown", amount: 1 }],
        },
        {
          id: "key-up",
          trigger: { type: "key", key: "ArrowRight", phase: "up" },
          actions: [{ type: "increment", key: "keyUp", amount: 1 }],
        },
        {
          id: "wheel-up",
          trigger: { type: "wheel", targetId: "submit", axis: "y", direction: "up" },
          actions: [{ type: "increment", key: "wheelUp", amount: 1 }],
        },
        {
          id: "wheel-right",
          trigger: { type: "wheel", targetId: "submit", axis: "x", direction: "right" },
          actions: [{ type: "increment", key: "wheelRight", amount: 1 }],
        },
        {
          id: "drag-cancel",
          trigger: { type: "drag", targetId: "submit", phase: "cancel" },
          actions: [{ type: "increment", key: "dragCancelled", amount: 1 }],
        },
        {
          id: "focus",
          trigger: { type: "focus", targetId: "submit" },
          actions: [{ type: "increment", key: "focused", amount: 1 }],
        },
        {
          id: "blur",
          trigger: { type: "blur", targetId: "submit" },
          actions: [{ type: "increment", key: "blurred", amount: 1 }],
        },
      ],
    },
  ],
}

describe("centralized input event contract", () => {
  it("routes keydown and keyup as distinct transitions", () => {
    const engine = new InteractiveEngine(composition)
    engine.dispatch({ type: "key", key: "ArrowRight", phase: "down" })
    engine.dispatch({ type: "key", key: "ArrowRight", phase: "up" })
    expect(engine.state.keyDown).toBe(1)
    expect(engine.state.keyUp).toBe(1)
  })

  it("uses keydown as the backward-compatible default phase", () => {
    const engine = new InteractiveEngine(composition)
    engine.dispatch({ type: "key", key: "ArrowRight" })
    expect(engine.state.keyDown).toBe(1)
    expect(engine.state.keyUp).toBe(0)
  })

  it("filters wheel triggers by node, axis, and direction", () => {
    const engine = new InteractiveEngine(composition)
    engine.dispatch({ type: "wheel", targetId: "submit", deltaX: 0, deltaY: -12 })
    engine.dispatch({ type: "wheel", targetId: "submit", deltaX: 0, deltaY: 12 })
    engine.dispatch({ type: "wheel", targetId: "submit", deltaX: 12, deltaY: 0 })
    engine.dispatch({ type: "wheel", targetId: "other", deltaX: 0, deltaY: -12 })
    expect(engine.state.wheelUp).toBe(1)
    expect(engine.state.wheelRight).toBe(1)
  })

  it("routes cancellation, focus, and blur independently", () => {
    const engine = new InteractiveEngine(composition)
    engine.dispatch({ type: "drag", targetId: "submit", phase: "cancel" })
    engine.dispatch({ type: "focus", targetId: "submit" })
    engine.dispatch({ type: "blur", targetId: "submit" })
    expect(engine.state.dragCancelled).toBe(1)
    expect(engine.state.focused).toBe(1)
    expect(engine.state.blurred).toBe(1)
  })
})
