import { describe, expect, test } from "bun:test"
import { createVoiceBargeInGate } from "./voice-barge-in"

describe("voice barge-in speech gate", () => {
  test("requires consecutive speech frames while output is speaking", () => {
    const gate = createVoiceBargeInGate({ minimumSpeechFrames: 2 })

    expect(gate.observe(0.08, 0.02, true)).toBe(false)
    expect(gate.observe(0.01, 0.02, true)).toBe(false)
    expect(gate.observe(0.08, 0.02, true)).toBe(false)
    expect(gate.observe(0.09, 0.02, true)).toBe(true)
  })

  test("triggers only once during one continuous spoken interruption", () => {
    const gate = createVoiceBargeInGate()

    expect(gate.observe(0.08, 0.02, true)).toBe(false)
    expect(gate.observe(0.09, 0.02, true)).toBe(true)
    expect(gate.observe(0.1, 0.02, true)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(false)
    expect(gate.observe(0.1, 0.02, false)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(false)
  })

  test("does not trigger when the mic is not speaking over TTS", () => {
    const gate = createVoiceBargeInGate()

    expect(gate.observe(0.1, 0.02, false)).toBe(false)
    expect(gate.observe(0.1, 0.02, false)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(true)
  })

  test("resets after an utterance so a later interruption can trigger", () => {
    const gate = createVoiceBargeInGate()

    expect(gate.observe(0.1, 0.02, true)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(true)
    gate.reset()
    expect(gate.observe(0.1, 0.02, true)).toBe(false)
    expect(gate.observe(0.1, 0.02, true)).toBe(true)
  })
})
