import { createVoiceTicketStore, type VoiceTicketContext } from "@diveeoi/voice/access"
import { randomBytes } from "node:crypto"
import { existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { resolveVoiceGatewayRuntime } from "./gateway-runtime"
import { createVoiceGatewayManager } from "./gateway-manager"
import { createVoiceGatewayChildEnvironment, resolveVoiceGatewayConfig } from "./gateway-config"
import {
  createVoiceSessionEventHandler,
  type VoiceTurnComplete,
  type VoiceTurnInterrupt,
} from "./session-events"
import { GlobalBus as GlobalBusRef } from "@/bus/global"

/**
 * Voice bridge: connects the main server's session event stream to the voice
 * gateway (packages/voice, `bun src/server.ts`).
 *
 * Plain module (not an Effect service): its whole state is process-global by
 * nature — one GlobalBus subscription, one child gateway, one ticket store —
 * and the `/voice/*` route handlers are its only callers (repo rule: plain
 * async glue passes explicit context; no ambient instance shims).
 *
 * - The prompt-input voice pill registers a session via `listen`; the route
 *   handler also gets a one-time WS ticket for `/voice/ws` (mirrors the pty
 *   ticket pattern).
 * - While a session is registered, assistant TEXT parts streamed through the
 *   GlobalBus (`message.part.updated` / `message.part.delta`) are split into
 *   speakable sentences with the shared StreamingChunker and forwarded to the
 *   gateway's `POST /voice/say`, which synthesizes and broadcasts the audio.
 * - Reasoning/tool parts are never spoken: part types are tracked from
 *   `message.part.updated` and only `type: "text"` deltas feed the chunker.
 *
 * The gateway is lazy: the first `listen` starts it as a child process
 * (`bun packages/voice/src/server.ts`) unless `VOICE_GATEWAY_URL` points at an
 * already-running one.
 */

export class VoiceGatewayUnavailableError extends Error {
  override readonly name = "VoiceGatewayUnavailable"
}

// One high-entropy secret is stable for this main-server process. External
// gateways must provide their own shared secret through VOICE_BRIDGE_TOKEN.
const generatedBridgeToken = randomBytes(32).toString("base64url")
function gatewayConfig() {
  return resolveVoiceGatewayConfig(process.env, generatedBridgeToken)
}
const gatewayURL = (): URL => gatewayConfig().url
const voiceServerTs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../voice/src/server.ts")

const listeningSessions = new Map<string, "en" | "ar">()
const tickets = createVoiceTicketStore()
const sayQueues = new Map<string, Promise<void>>()
const cancelledTurnIDs = new Map<string, number>()

function turnKey(sessionID: string, turnID: string) {
  return `${sessionID}:${turnID}`
}

function markTurnCancelled(sessionID: string, turnID: string) {
  cancelledTurnIDs.set(turnKey(sessionID, turnID), Date.now())
  if (cancelledTurnIDs.size > 512) {
    const oldest = [...cancelledTurnIDs.entries()].sort((a, b) => a[1] - b[1]).slice(0, 128)
    for (const [key] of oldest) cancelledTurnIDs.delete(key)
  }
}

function isTurnCancelled(sessionID: string, turnID: string) {
  return cancelledTurnIDs.has(turnKey(sessionID, turnID))
}

let busListener: ((event: unknown) => void) | null = null

function log(...parts: unknown[]) {
  console.log("[voice]", ...parts)
}

async function gatewayHealthy(timeoutMs = 1500): Promise<boolean> {
  try {
    const response = await fetch(new URL("/healthz", gatewayURL()), {
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    })
    return response.ok
  } catch {
    return false
  }
}

function gatewayChildEnvironment(): Record<string, string> {
  return createVoiceGatewayChildEnvironment(process.env, gatewayConfig())
}

function spawnGateway(): Bun.Subprocess<"ignore", "inherit", "inherit"> {
  const runtime = resolveVoiceGatewayRuntime({
    execPath: process.execPath,
    executableDirectory: path.dirname(process.execPath),
    sourceEntrypoint: voiceServerTs,
    env: process.env,
    exists: existsSync,
  })
  if (!runtime) {
    throw new Error(
      "voice gateway executable is missing; install diveeoi-voice-gateway beside DiveeOI or build packages/voice",
    )
  }
  log("spawning supervised voice gateway:", runtime.command, ...runtime.args)
  return Bun.spawn([runtime.command, ...runtime.args], {
    env: gatewayChildEnvironment(),
    cwd: runtime.mode === "development" ? path.dirname(voiceServerTs) : path.dirname(runtime.command),
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  })
}

const gatewayManager = createVoiceGatewayManager({
  external: () => gatewayConfig().external,
  healthy: gatewayHealthy,
  spawn: spawnGateway,
  log,
  startupTimeoutMs: 12_000,
  stopTimeoutMs: 2_500,
  pollIntervalMs: 250,
})

function ensureGateway(): Promise<boolean> {
  // Validate URL/TLS/token configuration before attempting either an external
  // connection or a child launch.
  gatewayURL()
  return gatewayManager.ensure()
}

let shuttingDown = false
let shutdownPromise: Promise<void> | null = null
const gatewayRequestControllers = new Set<AbortController>()

function gatewayRequestSignal(timeoutMs: number, parentSignal?: AbortSignal) {
  const controller = new AbortController()
  gatewayRequestControllers.add(controller)
  const signals: AbortSignal[] = [controller.signal, AbortSignal.timeout(timeoutMs)]
  if (parentSignal) signals.push(parentSignal)

  return {
    signal: AbortSignal.any(signals),
    release: () => gatewayRequestControllers.delete(controller),
  }
}

export function shutdown(): Promise<void> {
  if (shutdownPromise) return shutdownPromise
  shuttingDown = true

  if (busListener) {
    GlobalBusRef.off("event", busListener)
    busListener = null
  }

  listeningSessions.clear()
  sessionEvents.clear()
  sayQueues.clear()
  cancelledTurnIDs.clear()

  for (const controller of gatewayRequestControllers) controller.abort()
  gatewayRequestControllers.clear()

  shutdownPromise = gatewayManager.shutdown()
  return shutdownPromise
}

export function gatewayStatus() {
  return gatewayManager.status()
}

// TTS language is detected per sentence: a session can answer in either
// language regardless of the recognizer language the pill registered.
const detectLang = (text: string): "en" | "ar" => (/[\u0600-\u06FF]/.test(text) ? "ar" : "en")

function say(text: string, sessionID: string, turnID: string, chunk: number) {
  const key = turnKey(sessionID, turnID)
  const previous = sayQueues.get(key) ?? Promise.resolve()
  const pending = previous
    .catch(() => {})
    .then(async () => {
      if (shuttingDown || !listeningSessions.has(sessionID) || isTurnCancelled(sessionID, turnID)) return
      const lang = detectLang(text)
      const request = gatewayRequestSignal(5000)
      try {
        const response = await fetch(new URL("/voice/say", gatewayURL()), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-voice-bridge": gatewayConfig().bridgeToken,
          },
          body: JSON.stringify({ text, lang, sessionId: sessionID, turnId: turnID, chunk }),
          signal: request.signal,
        })
        if (!response.ok && response.status !== 409) {
          log("say rejected (" + response.status + ") for session " + sessionID)
        }
      } catch {
        if (!shuttingDown) log("say failed for session " + sessionID + " (gateway down?)")
      } finally {
        request.release()
      }
    })
  sayQueues.set(key, pending)
  void pending.finally(() => {
    if (sayQueues.get(key) === pending) sayQueues.delete(key)
  })
}

function completeSpeech(turn: VoiceTurnComplete) {
  const key = turnKey(turn.sessionID, turn.turnID)
  const previous = sayQueues.get(key) ?? Promise.resolve()
  const pending = previous
    .catch(() => {})
    .then(async () => {
      if (shuttingDown || !listeningSessions.has(turn.sessionID) || isTurnCancelled(turn.sessionID, turn.turnID)) return
      const request = gatewayRequestSignal(5000)
      try {
        const response = await fetch(new URL("/voice/complete", gatewayURL()), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-voice-bridge": gatewayConfig().bridgeToken,
          },
          body: JSON.stringify({ sessionId: turn.sessionID, turnId: turn.turnID }),
          signal: request.signal,
        })
        if (!response.ok && response.status !== 409) {
          log("turn completion rejected (" + response.status + ") for session " + turn.sessionID)
        }
      } catch {
        if (!shuttingDown) log("turn completion failed for session " + turn.sessionID)
      } finally {
        request.release()
      }
    })
  sayQueues.set(key, pending)
  void pending.finally(() => {
    if (sayQueues.get(key) === pending) sayQueues.delete(key)
  })
}

function interruptSpeech(turn: VoiceTurnInterrupt) {
  markTurnCancelled(turn.sessionID, turn.turnID)
  if (shuttingDown) return
  void (async () => {
    const request = gatewayRequestSignal(5000)
    try {
      const response = await fetch(new URL("/voice/interrupt", gatewayURL()), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-voice-bridge": gatewayConfig().bridgeToken,
        },
        body: JSON.stringify({
          sessionId: turn.sessionID,
          turnId: turn.turnID,
          reason: turn.reason,
        }),
        signal: request.signal,
      })
      if (!response.ok && response.status !== 409) {
        log("voice interrupt rejected (" + response.status + ") for session " + turn.sessionID)
      }
    } catch {
      if (!shuttingDown) log("voice interrupt failed for session " + turn.sessionID)
    } finally {
      request.release()
    }
  })()
}

const sessionEvents = createVoiceSessionEventHandler({
  isListening: (sessionID) => listeningSessions.has(sessionID),
  speak: ({ sessionID, turnID, chunk, text }) => say(text, sessionID, turnID, chunk),
  interrupt: interruptSpeech,
  complete: completeSpeech,
})

export function dropSession(sessionID: string) {
  sessionEvents.dropSession(sessionID, "disabled")
  listeningSessions.delete(sessionID)
}

function onBusEvent(event: unknown) {
  sessionEvents.handle(event)
}

function ensureBusListener() {
  if (busListener) return
  busListener = onBusEvent
  GlobalBusRef.on("event", busListener)
}

export interface ListenResult {
  ticket: string | null
}

export async function listen(input: { sessionID: string; lang: "en" | "ar"; on: boolean }): Promise<ListenResult> {
  if (!input.on) {
    dropSession(input.sessionID)
    return { ticket: null }
  }
  if (shuttingDown) throw new VoiceGatewayUnavailableError("voice gateway is shutting down")

  const healthy = await ensureGateway()
  if (!healthy || shuttingDown) {
    throw new VoiceGatewayUnavailableError(
      "voice gateway is not running and could not be started (needs the packaged gateway or a Bun development runtime)",
    )
  }

  listeningSessions.set(input.sessionID, input.lang)
  ensureBusListener()
  return { ticket: tickets.issue(input.sessionID) }
}

export function consumeTicket(ticket: string): VoiceTicketContext | null {
  return tickets.consume(ticket)
}

export function gatewayHttpTarget(requestURL: URL): URL {
  return new URL(requestURL.pathname + requestURL.search, gatewayURL())
}

export function gatewayWebSocketTarget(context: VoiceTicketContext): URL {
  const config = gatewayConfig()
  const target = new URL("/voice/ws", config.url)
  target.protocol = config.url.protocol === "https:" ? "wss:" : "ws:"
  target.searchParams.set("bridge", config.bridgeToken)
  target.searchParams.set("session", context.sessionID)
  target.searchParams.set("channel", context.channelID)
  return target
}

const MAX_RENDERED_AUDIO_BYTES = 16 * 1024 * 1024 + 44

export async function renderAudio(input: {
  text: string
  lang?: "en" | "ar"
  signal?: AbortSignal
}): Promise<Uint8Array> {
  if (shuttingDown) throw new VoiceGatewayUnavailableError("voice gateway is shutting down")
  if (!(await ensureGateway()) || shuttingDown) {
    throw new VoiceGatewayUnavailableError("voice gateway is unavailable")
  }

  const request = gatewayRequestSignal(65_000, input.signal)
  try {
    const response = await fetch(new URL("/voice/render-audio", gatewayURL()), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-voice-bridge": gatewayConfig().bridgeToken,
      },
      body: JSON.stringify({ text: input.text, lang: input.lang ?? detectLang(input.text) }),
      signal: request.signal,
    })

    if (!response.ok) {
      const detail = await response.text().catch(() => "")
      throw new Error(
        "voice audio render failed (" + response.status + ")" + (detail ? ": " + detail.slice(0, 240) : ""),
      )
    }

    const contentType = response.headers.get("content-type") ?? ""
    if (!contentType.toLowerCase().includes("audio/wav")) {
      await response.body?.cancel().catch(() => {})
      throw new Error("voice gateway returned an unexpected audio content type")
    }

    const reader = response.body?.getReader()
    if (!reader) throw new Error("voice gateway returned an empty audio response")
    const chunks: Uint8Array[] = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        total += value.byteLength
        if (total > MAX_RENDERED_AUDIO_BYTES) {
          await reader.cancel().catch(() => {})
          throw new Error("voice audio response exceeds the 16 MiB size limit")
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }

    if (total < 44) throw new Error("voice gateway returned an invalid WAV file")
    const wav = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      wav.set(chunk, offset)
      offset += chunk.byteLength
    }
    if (
      String.fromCharCode(...wav.subarray(0, 4)) !== "RIFF" ||
      String.fromCharCode(...wav.subarray(8, 12)) !== "WAVE"
    ) {
      throw new Error("voice gateway returned an invalid WAV header")
    }
    return wav
  } finally {
    request.release()
  }
}

/** Diagnostics. */
export function status(): { gateway: string; listening: string[] } {
  return { gateway: gatewayURL().origin, listening: [...listeningSessions.keys()] }
}
