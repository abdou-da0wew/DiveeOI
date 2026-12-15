import { describe, expect, test } from "bun:test"
import { createVoicePlaybackTurnGuard } from "./voice-playback-turn"

describe("voice playback turn guard", () => {
  test("accepts audio only for the currently adopted LLM turn", () => {
    const guard = createVoicePlaybackTurnGuard()
    guard.adopt("turn-1")

    expect(guard.acceptsAudio("turn-1")).toBe(true)
    expect(guard.acceptsAudio("turn-old")).toBe(false)
  })

  test("local barge-in suppresses more PCM but keeps the cancellation acknowledgement matchable", () => {
    const guard = createVoicePlaybackTurnGuard()
    guard.adopt("turn-1")

    expect(guard.cancel()).toBe("turn-1")
    expect(guard.current()).toBe("turn-1")
    expect(guard.acceptsAudio("turn-1")).toBe(false)
    expect(guard.acceptsControl("turn-1")).toBe(true)
    expect(guard.finish("turn-1")).toBe(true)
    expect(guard.current()).toBeNull()
  })

  test("a new turn invalidates old cancellation acknowledgements", () => {
    const guard = createVoicePlaybackTurnGuard()
    guard.adopt("turn-1")
    guard.cancel()
    guard.adopt("turn-2")

    expect(guard.acceptsAudio("turn-1")).toBe(false)
    expect(guard.acceptsControl("turn-1")).toBe(false)
    expect(guard.acceptsAudio("turn-2")).toBe(true)
    expect(guard.finish("turn-1")).toBe(false)
    expect(guard.current()).toBe("turn-2")
  })

  test("untagged legacy events remain compatible", () => {
    const guard = createVoicePlaybackTurnGuard()
    guard.adopt(null)

    expect(guard.acceptsAudio()).toBe(true)
    expect(guard.acceptsControl()).toBe(true)
    expect(guard.finish()).toBe(true)
  })
})
