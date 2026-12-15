import { createEffect, on, onCleanup, createSignal } from "solid-js"
import { createStore } from "solid-js/store"
import { authFetch } from "@/utils/auth-client"
import { createVoiceBargeInGate } from "./voice-barge-in"
import { createVoicePlaybackTurnGuard } from "./voice-playback-turn"

/**
 * Voice-mode client for the prompt input (M1).
 *
 * Mirrors the M0 demo client (packages/voice/web/app.js) but talks to the
 * gateway through the main server's `/voice/*` mount:
 *
 *   enable() → POST /voice/listen (authed; ticket + bridge registration)
 *            → WS /voice/ws?ticket=… (proxied; mic frames in, audio out)
 *
 * Transcript finals come back as `session-student` (session mode disables the
 * gateway's scripted teacher); teacher audio arrives as `tts-audio` PCM frames
 * regardless of whether the reply was spoken by the bridge or the demo script.
 */

export type VoiceStatus = "off" | "connecting" | "idle" | "listening" | "thinking" | "speaking" | "error"

export interface VoiceClientOptions {
  /** Session to attach spoken replies to; `undefined` = new session (listen with empty id). */
  sessionID: () => string | undefined
  sttEngine: () => "local" | "cloud"
  sttLang: () => "auto" | "en" | "ar"
  autoCorrect?: () => boolean
  autoSpeak?: () => boolean
  ttsSpeed?: () => number
  ttsVoice?: () => string
  /** Prefer CUDA for native Supertonic TTS when the installed ONNX Runtime supports it. */
  gpu?: () => boolean
  /** Draft mode: gateway keeps the HUD listening; the pill holds the draft for review. */
  draftMode?: () => boolean
  /** Abort the attached LLM session when the user explicitly interrupts spoken output. */
  onInterrupt?: () => void | Promise<void>
  /** Recognized transcript ready for the prompt input (already auto-corrected). */
  onFinal: (text: string, lang: "en" | "ar") => void
}

interface VoiceStore {
  status: VoiceStatus
  partial: string
  partialLang: "en" | "ar"
  notice: string | null
}

const ENDPOINT_SILENCE_MS = 600
const VOICE_THRESHOLD = 0.02

export function createVoiceClient(options: VoiceClientOptions) {
  const [store, setStore] = createStore<VoiceStore>({
    status: "off",
    partial: "",
    partialLang: "en",
    notice: null,
  })

  let ws: WebSocket | null = null
  let ticket: string | null = null
  let ticketSessionID = ""
  let sessionTransition = 0
  // Reconnect state: tickets are one-time, so a drop must never reuse one —
  // onclose clears it and a bounded backoff re-fetches a fresh ticket.
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectAttempts = 0
  let userDisabled = false

  // ---------------------------------------------------------------- audio ---
  let ttsSampleRate = 44100
  const playback = { ctx: null as AudioContext | null, queue: [] as AudioBufferSourceNode[], nextTime: 0 }
  const playbackTurns = createVoicePlaybackTurnGuard()

  function playbackCtx(): AudioContext | null {
    try {
      if (!playback.ctx) playback.ctx = new AudioContext()
      if (playback.ctx.state === "suspended") void playback.ctx.resume().catch(() => {})
      return playback.ctx
    } catch {
      return null
    }
  }

  function playPcmChunk(b64: string) {
    const ctx = playbackCtx()
    if (!ctx) return
    try {
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const samples = new Int16Array(bytes.buffer)
      const buffer = ctx.createBuffer(1, samples.length, ttsSampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 32768
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      const now = ctx.currentTime
      if (playback.nextTime < now) playback.nextTime = now + 0.02
      src.start(playback.nextTime)
      playback.nextTime += buffer.duration
      playback.queue.push(src)
      src.onended = () => {
        const idx = playback.queue.indexOf(src)
        if (idx >= 0) playback.queue.splice(idx, 1)
      }
    } catch {
      // A corrupt frame must never break the session.
    }
  }

  function stopAllPlayback(clearTurn = true) {
    for (const src of [...playback.queue]) {
      try {
        src.stop()
      } catch {
        /* already stopped */
      }
    }
    playback.queue.length = 0
    playback.nextTime = 0
    if (clearTurn) playbackTurns.clear()
  }

  // ------------------------------------------------------------------ mic ---
  const bargeInGate = createVoiceBargeInGate({ minimumSpeechFrames: 2 })
  const mic = {
    stream: null as MediaStream | null,
    node: null as ScriptProcessorNode | null,
    ctx: null as AudioContext | null,
    on: false,
    silenceMs: 0,
    sawSpeech: false,
  }

  function downsampleTo16k(input: Float32Array, fromRate: number): Int16Array {
    const ratio = fromRate / 16000
    const n = Math.floor(input.length / ratio)
    const out = new Int16Array(n)
    for (let i = 0; i < n; i++) {
      // block-average downsample (adequate for speech STT)
      const start = Math.floor(i * ratio)
      const end = Math.min(Math.floor((i + 1) * ratio), input.length)
      let sum = 0
      for (let j = start; j < end; j++) sum += input[j]
      const v = sum / Math.max(1, end - start)
      out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)))
    }
    return out
  }

  async function startMic() {
    mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } })
    mic.ctx = new AudioContext()
    const source = mic.ctx.createMediaStreamSource(mic.stream)
    const processor = mic.ctx.createScriptProcessor(4096, 1, 1)
    mic.node = processor
    source.connect(processor)
    processor.connect(mic.ctx.destination)
    mic.on = true
    mic.silenceMs = 0
    mic.sawSpeech = false
    bargeInGate.reset()
    processor.onaudioprocess = (event) => {
      if (!mic.on) return
      const input = event.inputBuffer.getChannelData(0)
      const pcm16 = downsampleTo16k(input, mic.ctx!.sampleRate)
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(pcm16.buffer)
      // endpointing: 600ms of silence after speech triggers a flush
      let peak = 0
      for (let i = 0; i < input.length; i++) peak = Math.max(peak, Math.abs(input[i]))
      if (bargeInGate.observe(peak, VOICE_THRESHOLD, store.status === "speaking")) {
        bargeIn()
      }
      if (peak > VOICE_THRESHOLD) {
        mic.sawSpeech = true
        mic.silenceMs = 0
      } else if (mic.sawSpeech) {
        mic.silenceMs += (input.length / mic.ctx!.sampleRate) * 1000
        if (mic.silenceMs >= ENDPOINT_SILENCE_MS) {
          mic.sawSpeech = false
          mic.silenceMs = 0
          bargeInGate.reset()
          send({ type: "stt-flush" })
        }
      }
    }
    send({ type: "mic-active", active: true })
  }

  function stopMic() {
    mic.on = false
    send({ type: "mic-active", active: false })
    try {
      mic.node?.disconnect()
      mic.stream?.getTracks().forEach((track) => track.stop())
      void mic.ctx?.close()
    } catch {
      /* already closed */
    }
    mic.stream = mic.node = mic.ctx = null
  }

  // ------------------------------------------------------------------- ws ---
  function send(obj: Record<string, unknown>, target: WebSocket | null = ws) {
    if (target && target.readyState === WebSocket.OPEN) target.send(JSON.stringify(obj))
  }

  function sendVoiceConfig(target: WebSocket | null = ws) {
    send(
      {
        type: "voice-config",
        sttEngine: options.sttEngine(),
        sttLang: options.sttLang(),
        autoCorrect: options.autoCorrect?.() ?? true,
        autoSpeak: options.autoSpeak?.() ?? true,
        speed: options.ttsSpeed?.() ?? 1.05,
        voice: options.ttsVoice?.() ?? "M1",
        draftMode: options.draftMode?.(),
        gpu: options.gpu?.() ?? true,
      },
      target,
    )
  }

  // Settings are reactive. Keep a connected voice session in sync rather than
  // only reading values once when the websocket first opens.
  createEffect(() => {
    options.sttEngine()
    options.sttLang()
    options.autoCorrect?.()
    options.autoSpeak?.()
    options.ttsSpeed?.()
    options.ttsVoice?.()
    options.gpu?.()
    options.draftMode?.()
    if (ws?.readyState === WebSocket.OPEN) sendVoiceConfig(ws)
  })

  function handleMessage(m: Record<string, any>) {
    switch (m.type) {
      case "state":
        setStore("status", m.state as VoiceStatus)
        break
      case "session-error": {
        userDisabled = true
        sessionTransition++
        setStore("status", "error")
        setStore("notice", String(m.message ?? "voice session was rejected"))
        stopMic()
        stopAllPlayback()
        const rejectedSocket = ws
        const rejectedSessionID = ticketSessionID
        ws = null
        ticket = null
        ticketSessionID = ""
        rejectedSocket?.close(4003, "voice session rejected")
        void authFetch("/voice/listen", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionID: rejectedSessionID, on: false }),
        }).catch(() => {})
        break
      }
      case "tts-ready":
        ttsSampleRate = m.sample_rate ?? 44100
        break
      case "config":
        if (m.notice) setStore("notice", String(m.notice))
        break
      case "stt-partial":
        setStore("partial", String(m.text ?? ""))
        setStore("partialLang", m.lang === "ar" ? "ar" : "en")
        break
      case "stt-final":
        setStore("partial", "")
        break
      case "session-student":
        options.onFinal(String(m.text ?? ""), m.lang === "ar" ? "ar" : "en")
        break
      case "teacher-chunk": {
        const turnID = typeof m.turnId === "string" ? m.turnId : null
        if (playbackTurns.current() !== turnID) {
          stopAllPlayback()
          playbackTurns.adopt(turnID)
        }
        break
      }
      case "tts-audio": {
        const turnID = typeof m.turnId === "string" ? m.turnId : undefined
        if (!playbackTurns.acceptsAudio(turnID)) break
        playPcmChunk(String(m.b64 ?? ""))
        break
      }
      case "tts-interrupted": {
        const turnID = typeof m.turnId === "string" ? m.turnId : undefined
        if (!playbackTurns.acceptsControl(turnID)) break
        stopAllPlayback()
        resolveSpeakers()
        break
      }
      case "tts-done":
        // A reply can contain multiple independently styled speech segments.
        // Resolve only when the gateway confirms that the whole queue drained.
        break
      case "tts-pause": {
        const turnID = typeof m.turnId === "string" ? m.turnId : undefined
        if (!playbackTurns.acceptsAudio(turnID)) break
        const ctx = playbackCtx()
        const durationMs = Number(m.durationMs)
        if (ctx && Number.isFinite(durationMs)) {
          playback.nextTime = Math.max(playback.nextTime, ctx.currentTime) + Math.min(1500, Math.max(0, durationMs)) / 1000
        }
        break
      }
      case "tts-complete":
      case "tts-cancelled": {
        const turnID = typeof m.turnId === "string" ? m.turnId : undefined
        if (!playbackTurns.finish(turnID)) break
        resolveSpeakers()
        break
      }
      default:
        break
    }
  }

  function scheduleReconnect() {
    if (userDisabled || reconnectTimer) return
    reconnectAttempts++
    const delay = Math.min(500 * 2 ** (reconnectAttempts - 1), 8000)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      void reauthAndConnect().catch(() => scheduleReconnect())
    }, delay)
  }

  // Re-fetch a FRESH one-time ticket through the authed /voice/listen call and
  // reconnect with it — the poisoned-reconnect fix (a consumed ticket is never
  // reused, and every attempt re-authenticates).
  async function reauthAndConnect() {
    const transition = ++sessionTransition
    const sessionID = options.sessionID() ?? ""
    const response = await authFetch("/voice/listen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionID,
        lang: options.sttLang(),
        on: true,
      }),
    })
    if (transition !== sessionTransition || userDisabled) return
    if (!response.ok) {
      scheduleReconnect()
      return
    }
    const data = (await response.json().catch(() => null)) as { ticket?: string | null } | null
    if (!data?.ticket) {
      scheduleReconnect()
      return
    }
    if (transition !== sessionTransition || userDisabled) return
    ticket = data.ticket
    ticketSessionID = sessionID
    connect()
  }

  function connect() {
    if (!ticket) return
    const protocol = location.protocol === "https:" ? "wss" : "ws"
    const socket = new WebSocket(`${protocol}://${location.host}/voice/ws?ticket=${encodeURIComponent(ticket)}`)
    ws = socket
    socket.binaryType = "arraybuffer"
    socket.onopen = () => {
      if (ws !== socket) {
        socket.close()
        return
      }
      reconnectAttempts = 0
      send(
        {
          type: "session-listen",
          sessionId: ticketSessionID,
          lang: options.sttLang() === "ar" ? "ar" : "en",
        },
        socket,
      )
      sendVoiceConfig(socket)
      setStore("status", "idle")
      setStore("notice", null)
      void startMic().catch((error: unknown) => {
        setStore("status", "error")
        setStore("notice", String((error as Error)?.message ?? error))
      })
    }
    socket.onclose = () => {
      if (ws !== socket) return
      ws = null
      ticket = null // one-time ticket consumed — never reconnect with it
      if (userDisabled) return
      if (reconnectAttempts >= 5) {
        setStore("status", "error")
        setStore("notice", "connection lost")
        return
      }
      scheduleReconnect()
    }
    socket.onmessage = (event) => {
      if (ws !== socket) return
      if (typeof event.data !== "string") return
      try {
        handleMessage(JSON.parse(event.data))
      } catch {
        /* ignore malformed frames */
      }
    }
  }

  // ----------------------------------------------------------------- flow ---
  async function enable() {
    if (store.status !== "off") return
    userDisabled = false
    const transition = ++sessionTransition
    const sessionID = options.sessionID() ?? ""
    reconnectAttempts = 0
    setStore("status", "connecting")
    setStore("notice", null)
    setStore("partial", "")
    try {
      const response = await authFetch("/voice/listen", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionID,
          lang: options.sttLang() === "ar" ? "ar" : "en",
          on: true,
        }),
      })
      if (transition !== sessionTransition || userDisabled) return
      if (!response.ok) {
        const detail = await response.json().catch(() => null)
        setStore("status", "error")
        setStore(
          "notice",
          (detail as { error?: string } | null)?.error ?? `voice unavailable (HTTP ${response.status})`,
        )
        return
      }
      const data = (await response.json()) as { ticket?: string | null }
      if (transition !== sessionTransition || userDisabled) return
      if (!data.ticket) {
        setStore("status", "error")
        setStore("notice", "voice gateway did not issue a connection ticket")
        return
      }
      ticket = data.ticket
      ticketSessionID = sessionID
      connect()
    } catch (error) {
      if (transition !== sessionTransition || userDisabled) return
      setStore("status", "error")
      setStore("notice", String((error as Error)?.message ?? error))
    }
  }

  async function disable() {
    if (store.status === "off") return
    userDisabled = true
    sessionTransition++
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    reconnectAttempts = 0
    stopMic()
    stopAllPlayback()
    ws?.close()
    ws = null
    ticket = null
    ticketSessionID = ""
    setStore("status", "off")
    setStore("partial", "")
    setStore("notice", null)
    void authFetch("/voice/listen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionID: options.sessionID() ?? "", on: false }),
    }).catch(() => {})
  }

  /** Toggle from the mic pill. Tapping while the teacher speaks = barge-in. */
  function toggle() {
    if (store.status === "speaking") {
      bargeIn()
      return
    }
    if (store.status === "off") void enable()
    else void disable()
  }

  /** Stop spoken output immediately and abort the attached LLM turn. */
  function bargeIn() {
    // Keep the turn identity until the gateway's interruption acknowledgement
    // arrives, but reject all further PCM immediately.
    playbackTurns.cancel()
    stopAllPlayback(false)
    resolveSpeakers()
    send({ type: "barge-in" })
    const sessionID = options.sessionID()
    if (!sessionID || !options.onInterrupt) return
    void Promise.resolve(options.onInterrupt()).catch(() => {
      setStore("notice", "Could not interrupt the active DiveeOI response.")
    })
  }

  /**
   * Test/injection path: feed a transcript as if it had been recognized
   * (same route a real STT final takes). Used by QA and by demos without a mic.
   */
  function injectTranscript(text: string, lang: "en" | "ar") {
    send({ type: "stt-inject", text, lang })
  }

  // The first prompt on a new-session page creates the session: re-attach the
  // bridge (and the gateway's session mode) to the real session id.
  createEffect(
    on(
      () => options.sessionID(),
      (sessionID, previous) => {
        if (store.status === "off" || store.status === "error") return
        if (!sessionID || sessionID === previous) return
        const transition = ++sessionTransition
        const previousSessionID = previous ?? ""
        const oldSocket = ws
        if (oldSocket?.readyState === WebSocket.OPEN) {
          send({ type: "session-listen-off" }, oldSocket)
        }
        stopMic()
        stopAllPlayback()
        ws = null
        ticket = null
        oldSocket?.close(4001, "voice session changed")
        if (previousSessionID !== sessionID) {
          void authFetch("/voice/listen", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionID: previousSessionID, on: false }),
          }).catch(() => {})
        }
        setStore("status", "connecting")
        setStore("partial", "")
        void authFetch("/voice/listen", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sessionID,
            lang: options.sttLang() === "ar" ? "ar" : "en",
            on: true,
          }),
        })
          .then(async (response) => {
            if (!response.ok) throw new Error("voice session rebind failed (HTTP " + response.status + ")")
            const data = (await response.json().catch(() => null)) as { ticket?: string | null } | null
            if (!data?.ticket) throw new Error("voice gateway did not issue a session ticket")
            if (transition !== sessionTransition || userDisabled) return
            ticket = data.ticket
            ticketSessionID = sessionID
            reconnectAttempts = 0
            connect()
          })
          .catch((error: unknown) => {
            if (transition !== sessionTransition) return
            setStore("status", "error")
            setStore("notice", String((error as Error)?.message ?? error))
          })
      },
      { defer: true },
    ),
  )

  onCleanup(() => {
    void disable()
  })

  // --- speak (TTS) --------------------------------------------------------
  // Drives the gateway's speak-request handler (supertonic-3 chunked synth).
  // done resolves on the next tts-done / tts-interrupted / tts-cancelled.
  const speakResolvers: Array<() => void> = []
  function resolveSpeakers() {
    while (speakResolvers.length) speakResolvers.shift()?.()
  }
  function speak(text: string, lang?: "en" | "ar"): { stop: () => void; done: Promise<void> } {
    let resolve!: () => void
    const done = new Promise<void>((r) => (resolve = r))
    speakResolvers.push(resolve)
    send({ type: "speak-request", text, lang })
    return {
      stop: () => {
        send({ type: "speak-cancel" })
        resolveSpeakers()
      },
      done,
    }
  }

  return {
    store,
    toggle,
    bargeIn,
    injectTranscript,
    speak,
    /** Raw WS access is intentionally narrow: everything goes through send(). */
  }
}

// Active voice client for this app instance. The prompt input registers the
// client it creates; the session voice-speak bridge (auto-speak + the
// timeline "Hear" action) consumes it without owning a second connection.
const [activeVoiceClient, setActiveVoiceClientSignal] = createSignal<VoiceClient | null>(null)
export const setActiveVoiceClient = (client: VoiceClient | null) => setActiveVoiceClientSignal(client)
export const getActiveVoiceClient = () => activeVoiceClient()

export type VoiceClient = ReturnType<typeof createVoiceClient>
