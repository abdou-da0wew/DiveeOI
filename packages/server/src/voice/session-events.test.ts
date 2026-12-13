import { describe, expect, test } from "bun:test"
import {
  createVoiceSessionEventHandler,
  type VoiceSpeechChunk,
  type VoiceTurnComplete,
  type VoiceTurnInterrupt,
} from "./session-events"

function setup() {
  const listening = new Set<string>(["voice-session"])
  const spoken: VoiceSpeechChunk[] = []
  const interrupted: VoiceTurnInterrupt[] = []
  const completed: VoiceTurnComplete[] = []
  let nextTurn = 0
  const handler = createVoiceSessionEventHandler({
    isListening: (sessionID) => listening.has(sessionID),
    speak: (chunk) => spoken.push(chunk),
    interrupt: (turn) => interrupted.push(turn),
    complete: (turn) => completed.push(turn),
    createTurnID: () => `turn-${++nextTurn}`,
  })
  const emit = (type: string, properties: Record<string, unknown>) => handler.handle({ payload: { type, properties } })
  return { handler, emit, listening, spoken, interrupted, completed }
}

function assistantMessage(sessionID: string, messageID: string, extra: Record<string, unknown> = {}) {
  return {
    sessionID,
    info: { id: messageID, sessionID, role: "assistant", time: { created: 1 }, ...extra },
  }
}

function textPart(sessionID: string, messageID: string, partID: string, extra: Record<string, unknown> = {}) {
  return { id: partID, sessionID, messageID, type: "text", text: "", time: { start: 1 }, ...extra }
}

describe('voice session event lifecycle', () => {
  test('speaks assistant text only and never echoes user, reasoning, tool or ignored parts', () => {
    const ctx = setup()
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", {
      sessionID: "voice-session",
      info: { id: "user-1", sessionID: "voice-session", role: "user", time: { created: 1 } },
    })
    ctx.emit("message.part.updated", { part: textPart("voice-session", "user-1", "user-part") })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "user-1", partID: "user-part", field: "text", delta: "This is the user's own prompt and must stay silent." })

    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1"))
    ctx.emit("message.part.updated", { part: { ...textPart("voice-session", "assistant-1", "reasoning-1"), type: "reasoning" } })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "reasoning-1", field: "text", delta: "Private reasoning must stay silent." })
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "ignored-1", { ignored: true }) })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "ignored-1", field: "text", delta: "This part is explicitly ignored." })
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "synthetic-1", { synthetic: true }) })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "synthetic-1", field: "text", delta: "Synthetic tool scaffolding stays silent." })
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "answer-1") })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "answer-1", field: "text", delta: "Here is the answer." })
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "answer-1", { time: { start: 1, end: 2 } }) })

    expect(ctx.spoken.map((item) => item.text)).toEqual(["Here is the answer."])
    expect(ctx.spoken[0]).toMatchObject({ sessionID: "voice-session", turnID: "turn-1", chunk: 0 })
    expect(ctx.interrupted).toEqual([])
  })

  test('flushes the final incomplete sentence only after a normal assistant completion', () => {
    const ctx = setup()
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1"))
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "part-1") })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "part-1", field: "text", delta: "This final clause has no punctuation" })
    expect(ctx.spoken).toHaveLength(0)
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "idle" } })
    expect(ctx.spoken.map((item) => item.text)).toEqual(["This final clause has no punctuation"])
    expect(ctx.interrupted).toEqual([])
    expect(ctx.completed).toEqual([
      { sessionID: "voice-session", turnID: "turn-1", nextChunk: 1 },
    ])
    ctx.emit("session.idle", { sessionID: "voice-session" })
    expect(ctx.completed).toHaveLength(1)
  })

  test('aborted assistant message cancels the active turn without flushing its buffered tail', () => {
    const ctx = setup()
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1"))
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "part-1") })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "part-1", field: "text", delta: "This unfinished tail must never be spoken" })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1", {
      error: { name: "MessageAbortedError", data: { message: "Aborted" } },
    }))
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "idle" } })
    expect(ctx.spoken).toHaveLength(0)
    expect(ctx.interrupted).toEqual([{ sessionID: "voice-session", turnID: "turn-1", reason: "aborted" }])
    expect(ctx.completed).toHaveLength(0)
  })

  test('provider/session errors cancel buffered output instead of flushing a partial answer', () => {
    const ctx = setup()
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1"))
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "part-1") })
    ctx.emit("message.part.delta", {
      sessionID: "voice-session",
      messageID: "assistant-1",
      partID: "part-1",
      field: "text",
      delta: "A partial answer before the provider failed",
    })
    ctx.emit("session.error", {
      sessionID: "voice-session",
      error: { name: "APIError", message: "provider unavailable" },
    })
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "idle" } })
    expect(ctx.spoken).toHaveLength(0)
    expect(ctx.interrupted).toEqual([
      { sessionID: "voice-session", turnID: "turn-1", reason: "failed" },
    ])
    expect(ctx.completed).toHaveLength(0)

    ctx.emit("message.part.delta", {
      sessionID: "voice-session",
      messageID: "assistant-1",
      partID: "part-1",
      field: "text",
      delta: " Late data from the failed run.",
    })
    expect(ctx.spoken).toHaveLength(0)

    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-2"))
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-2", "part-2") })
    ctx.emit("message.part.delta", {
      sessionID: "voice-session",
      messageID: "assistant-2",
      partID: "part-2",
      field: "text",
      delta: "The next valid response.",
    })
    ctx.emit("message.part.updated", {
      part: textPart("voice-session", "assistant-2", "part-2", { time: { start: 1, end: 2 } }),
    })
    expect(ctx.spoken.map((item) => item.text)).toEqual(["The next valid response."])
  })

  test('cancels the prior response when a new LLM turn supersedes speech still playing', () => {
    const ctx = setup()
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1"))
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "part-1") })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "part-1", field: "text", delta: "A complete spoken answer." })
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "part-1", { time: { start: 1, end: 2 } }) })
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "idle" } })
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    expect(ctx.interrupted).toEqual([{ sessionID: "voice-session", turnID: "turn-1", reason: "superseded" }])
    expect(ctx.handler.turn("voice-session")).toMatchObject({ turnID: "turn-2", state: "active" })
  })

  test('drops buffered state and interrupts voice when a session is disabled', () => {
    const ctx = setup()
    ctx.emit("session.status", { sessionID: "voice-session", status: { type: "busy" } })
    ctx.emit("message.updated", assistantMessage("voice-session", "assistant-1"))
    ctx.emit("message.part.updated", { part: textPart("voice-session", "assistant-1", "part-1") })
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "part-1", field: "text", delta: "A response which is still streaming" })
    ctx.handler.dropSession("voice-session")
    expect(ctx.interrupted).toEqual([{ sessionID: "voice-session", turnID: "turn-1", reason: "disabled" }])
    expect(ctx.handler.turn("voice-session")).toBeUndefined()
    ctx.emit("message.part.delta", { sessionID: "voice-session", messageID: "assistant-1", partID: "part-1", field: "text", delta: "Late stale data" })
    expect(ctx.spoken).toHaveLength(0)
  })
})
