import type { StreamingChunker } from "@diveeoi/voice/chunker"

export type VoiceTurnState = "active" | "completed" | "cancelled"

export interface VoiceTurn {
  sessionID: string
  turnID: string
  state: VoiceTurnState
  nextChunk: number
}

export interface VoiceSpeechChunk {
  sessionID: string
  turnID: string
  chunk: number
  text: string
}

export interface VoiceTurnInterrupt {
  sessionID: string
  turnID: string
  reason: "aborted" | "failed" | "superseded" | "disabled"
}

export interface VoiceTurnComplete {
  sessionID: string
  turnID: string
  nextChunk: number
}

export interface VoiceSessionEventHandlerOptions {
  isListening: (sessionID: string) => boolean
  speak: (chunk: VoiceSpeechChunk) => void
  interrupt: (turn: VoiceTurnInterrupt) => void
  complete?: (turn: VoiceTurnComplete) => void
  createTurnID?: () => string
  maxChars?: number
}

export interface MessageState {
  sessionID: string
  role: "assistant" | "user"
  aborted: boolean
}

export interface PartState {
  sessionID: string
  messageID: string
  type: string
  ignored: boolean
}

export interface PartStream {
  sessionID: string
  messageID: string
  turnID: string
  chunker: StreamingChunker
}

export function record(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" ? (value as Record<string, any>) : undefined
}

export function isAborted(error: unknown): boolean {
  const name = record(error)?.name
  return name === "MessageAbortedError" || name === "AbortError"
}
