import { randomUUID } from "node:crypto"
import { StreamingChunker } from "@diveeoi/voice/chunker"
import {
  isAborted,
  record,
  type MessageState,
  type PartState,
  type PartStream,
  type VoiceSessionEventHandlerOptions,
  type VoiceTurn,
  type VoiceTurnComplete,
  type VoiceTurnInterrupt,
} from "./session-events-types"

export type { VoiceSessionEventHandlerOptions, VoiceSpeechChunk, VoiceTurn, VoiceTurnComplete, VoiceTurnInterrupt, VoiceTurnState } from "./session-events-types"

/**
 * Converts DiveeOI's real session/message/part event stream into ordered,
 * cancellable voice turns. Only assistant text parts can enter a speech queue.
 *
 * Message roles are correlated through message.updated rather than inferred
 * from part.type: user prompts are also text parts and must never be echoed.
 */
export function createVoiceSessionEventHandler(options: VoiceSessionEventHandlerOptions) {
  const createTurnID = options.createTurnID ?? randomUUID
  const messages = new Map<string, MessageState>()
  const parts = new Map<string, PartState>()
  const streams = new Map<string, PartStream>()
  const turns = new Map<string, VoiceTurn>()
  const terminalSessions = new Set<string>()

  function activeTurn(sessionID: string): VoiceTurn | undefined {
    const current = turns.get(sessionID)
    return current?.state === "active" ? current : undefined
  }

  function startTurn(sessionID: string): VoiceTurn {
    const previous = turns.get(sessionID)
    if (previous && previous.state !== "cancelled") {
      previous.state = "cancelled"
      options.interrupt({ sessionID, turnID: previous.turnID, reason: "superseded" })
    }
    discardSessionStreams(sessionID)
    const next: VoiceTurn = {
      sessionID,
      turnID: createTurnID(),
      state: "active",
      nextChunk: 0,
    }
    turns.set(sessionID, next)
    return next
  }

  function ensureTurn(sessionID: string): VoiceTurn {
    return activeTurn(sessionID) ?? startTurn(sessionID)
  }

  function discardSessionStreams(sessionID: string) {
    for (const [partID, stream] of streams) {
      if (stream.sessionID !== sessionID) continue
      streams.delete(partID)
    }
  }

  function interruptSession(sessionID: string, reason: VoiceTurnInterrupt["reason"]) {
    const current = turns.get(sessionID)
    discardSessionStreams(sessionID)
    if (!current || current.state === "cancelled") return
    current.state = "cancelled"
    options.interrupt({ sessionID, turnID: current.turnID, reason })
  }

  function emitChunk(stream: PartStream, text: string) {
    const turn = turns.get(stream.sessionID)
    if (!text.trim() || !turn || turn.state !== "active" || turn.turnID !== stream.turnID) return
    options.speak({
      sessionID: stream.sessionID,
      turnID: stream.turnID,
      chunk: turn.nextChunk++,
      text: text.trim(),
    })
  }

  function flushPart(partID: string) {
    const stream = streams.get(partID)
    if (!stream) return
    streams.delete(partID)
    const state = parts.get(partID)
    const message = messages.get(stream.messageID)
    if (
      terminalSessions.has(stream.sessionID) ||
      !state ||
      state.type !== "text" ||
      state.ignored ||
      message?.role !== "assistant" ||
      message.aborted ||
      message.sessionID !== stream.sessionID ||
      !options.isListening(stream.sessionID)
    ) {
      return
    }
    for (const chunk of stream.chunker.flush()) emitChunk(stream, chunk)
  }

  function completeTurn(sessionID: string) {
    const current = turns.get(sessionID)
    if (current?.state !== "active") return
    for (const [partID, stream] of [...streams]) {
      if (stream.sessionID === sessionID) flushPart(partID)
    }
    if (current.state !== "active") return
    current.state = "completed"
    options.complete?.({
      sessionID,
      turnID: current.turnID,
      nextChunk: current.nextChunk,
    })
  }

  function handle(event: unknown) {
    const payload = record(record(event)?.payload)
    const type = payload?.type
    if (!payload || typeof type !== "string") return
    const properties = record(payload.properties) ?? {}

    if (type === "message.updated") {
      const info = record(properties.info)
      if (!info?.id || !info.sessionID || (info.role !== "assistant" && info.role !== "user")) return
      const messageID = String(info.id)
      const sessionID = String(properties.sessionID ?? info.sessionID)
      messages.set(messageID, {
        sessionID,
        role: info.role,
        aborted: Boolean(info.error),
      })
      if (info.role === "assistant" && info.error) {
        terminalSessions.add(sessionID)
        interruptSession(sessionID, isAborted(info.error) ? "aborted" : "failed")
      }
      return
    }

    if (type === "message.part.updated") {
      const part = record(properties.part)
      if (!part?.id || !part.messageID || !part.sessionID) return
      const message = messages.get(String(part.messageID))
      const state: PartState = {
        sessionID: String(part.sessionID),
        messageID: String(part.messageID),
        type: String(part.type ?? ""),
        ignored: part.ignored === true || part.synthetic === true || message?.aborted === true,
      }
      parts.set(String(part.id), state)
      if (state.type !== "text" || state.ignored || message?.role !== "assistant") {
        streams.delete(String(part.id))
        return
      }
      if (part.time?.end != null) flushPart(String(part.id))
      return
    }

    if (type === "message.part.delta") {
      const partID = typeof properties.partID === "string" ? properties.partID : ""
      const messageID = typeof properties.messageID === "string" ? properties.messageID : ""
      const sessionID = typeof properties.sessionID === "string" ? properties.sessionID : ""
      if (!partID || !messageID || !sessionID || properties.field !== "text") return
      const part = parts.get(partID)
      const message = messages.get(messageID)
      if (
        !options.isListening(sessionID) ||
        terminalSessions.has(sessionID) ||
        !part ||
        part.type !== "text" ||
        part.ignored ||
        part.sessionID !== sessionID ||
        part.messageID !== messageID ||
        message?.role !== "assistant" ||
        message.aborted ||
        message.sessionID !== sessionID
      ) {
        return
      }
      const turn = ensureTurn(sessionID)
      let stream = streams.get(partID)
      if (!stream) {
        stream = {
          sessionID,
          messageID,
          turnID: turn.turnID,
          chunker: new StreamingChunker({ maxChars: options.maxChars ?? 220 }),
        }
        streams.set(partID, stream)
      }
      if (stream.turnID !== turn.turnID) {
        streams.delete(partID)
        stream = {
          sessionID,
          messageID,
          turnID: turn.turnID,
          chunker: new StreamingChunker({ maxChars: options.maxChars ?? 220 }),
        }
        streams.set(partID, stream)
      }
      for (const chunk of stream.chunker.push(String(properties.delta ?? ""))) emitChunk(stream, chunk)
      return
    }

    if (type === "message.part.removed") {
      const partID = String(properties.partID ?? "")
      if (partID) {
        streams.delete(partID)
        parts.delete(partID)
      }
      return
    }

    if (type === "message.removed") {
      const messageID = String(properties.messageID ?? "")
      if (!messageID) return
      messages.delete(messageID)
      for (const [partID, part] of parts) {
        if (part.messageID === messageID) {
          parts.delete(partID)
          streams.delete(partID)
        }
      }
      return
    }

    if (type === "session.status") {
      const sessionID = String(properties.sessionID ?? "")
      const status = record(properties.status)?.type
      if (!sessionID || !options.isListening(sessionID)) return
      if (status === "busy") {
        terminalSessions.delete(sessionID)
        if (!activeTurn(sessionID)) startTurn(sessionID)
      } else if (status === "idle") {
        completeTurn(sessionID)
        for (const [messageID, message] of messages) {
          if (message.sessionID === sessionID) messages.delete(messageID)
        }
        for (const [partID, part] of parts) {
          if (part.sessionID === sessionID) {
            parts.delete(partID)
            streams.delete(partID)
          }
        }
      }
      return
    }

    if (type === "session.idle") {
      const sessionID = String(properties.sessionID ?? "")
      if (!sessionID || !options.isListening(sessionID)) return
      completeTurn(sessionID)
      return
    }

    if (type === "session.error") {
      const sessionID = String(properties.sessionID ?? "")
      if (!sessionID) return
      const error = properties.error
      terminalSessions.add(sessionID)
      interruptSession(sessionID, isAborted(error) ? "aborted" : "failed")
    }
  }

  function dropSession(sessionID: string, reason: VoiceTurnInterrupt["reason"] = "disabled") {
    interruptSession(sessionID, reason)
    turns.delete(sessionID)
    terminalSessions.delete(sessionID)
    for (const [messageID, message] of messages) {
      if (message.sessionID === sessionID) messages.delete(messageID)
    }
    for (const [partID, part] of parts) {
      if (part.sessionID === sessionID) {
        parts.delete(partID)
        streams.delete(partID)
      }
    }
  }

  function clear() {
    for (const sessionID of turns.keys()) dropSession(sessionID, "disabled")
    turns.clear()
    terminalSessions.clear()
    messages.clear()
    parts.clear()
    streams.clear()
  }

  return {
    handle,
    dropSession,
    clear,
    turn: (sessionID: string) => turns.get(sessionID),
  }
}
