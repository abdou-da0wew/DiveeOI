/**
 * DiveeOI voice gateway (M0 demo): static UI + WebSocket hub + voice workers.
 *
 * Browser ⇄ WS ⇄ divee-voice (Rust sidecar): local Vosk STT, optional cloud
 * STT through a Rust HTTP client, and Supertonic-3 ONNX TTS. No Python process
 * participates in speech recognition or synthesis.
 *
 * The STT engine is a runtime setting (sttEngine: "local" | "cloud"). Cloud
 * errors fall back to the local engine for the session automatically.
 *
 * M1: a client can attach the gateway to a real app session with
 * `session-listen` (sessionId + lang). In that mode a recognized transcript is
 * forwarded to the app as `session-student` (the prompt input submits it) and
 * the scripted teacher stays silent — the real reply text arrives from the
 * session bridge via `POST /voice/say`, which feeds the same dispatchChunk →
 * TTS path. The demo script is still used when no session is attached.
 *
 * Run: bun src/server.ts
 * Env: VOICE_PORT, VOICE_STT_MODELS, ORT_DYLIB_PATH, DIVEEOI_GPU,
 *      VOICE_CLOUD_STT_PROVIDER, VOICE_CLOUD_STT_BASE_URL, VOICE_CLOUD_STT_MODEL,
 *      VOICE_CLOUD_STT_API_KEY_ENV (key value itself never handled here),
 *      VOICE_BRIDGE_TOKEN (required shared secret for internal gateway endpoints),
 *      VOICE_HOST (bind address, default 127.0.0.1)
 */
import { spawnNativeBackend, type JsonLineWorker } from "./native"
import { createVoiceChannelLease, isValidBridgeToken, sendToVoiceChannel } from "./access"
import { createRenderAudioCoordinator } from "./render-audio"
import {
  createCancelledTurnRegistry,
  createVoiceTurnCompletionTracker,
  removeVoiceTurnJobs,
} from "./turns"
import { StreamingChunker } from "./chunker"
import { correctTranscript } from "./autocorrect"
import { speakableForm } from "./glossary"
import { renderSpeechText } from "./speech-text"
import { TEACHER_TEXTS } from "./teacher-texts"
import { Buffer } from "node:buffer"
import { resolveVoiceRuntimePaths } from "./runtime-paths"
import type { ServerWebSocket } from "bun"
import process from "node:process"

const PORT = Number(process.env.VOICE_PORT ?? 4747)
const HOST = process.env.VOICE_HOST ?? "127.0.0.1"
const runtimePaths = resolveVoiceRuntimePaths({
  importMetaDir: import.meta.dir,
  executablePath: process.execPath,
  env: process.env,
})
const PKG = runtimePaths.packageDir
const CACHE_DIR = runtimePaths.cacheDir
const NATIVE_BIN = runtimePaths.nativeBinary
const NATIVE_MODELS = runtimePaths.modelsDir

const cloudCfg = {
  provider: process.env.VOICE_CLOUD_STT_PROVIDER ?? "groq",
  baseUrl: process.env.VOICE_CLOUD_STT_BASE_URL ?? "https://api.groq.com/openai/v1/audio/transcriptions",
  model: process.env.VOICE_CLOUD_STT_MODEL ?? "whisper-large-v3",
  apiKeyEnv: process.env.VOICE_CLOUD_STT_API_KEY_ENV ?? "VOICE_CLOUD_STT_API_KEY",
}

// ---------------------------------------------------------------- teacher ---
function pickReply(text: string, lang: "en" | "ar"): string {
  const t = text.toLowerCase()
  if (/photosynth|بناء ضوئي|ضوئي/.test(text) || /photosynth/.test(t)) {
    return TEACHER_TEXTS[lang].photosynthesis
  }
  if (/\b(hello|hi|hey)\b/.test(t) || /مرحبا|السلام|أهلا/.test(text)) {
    return TEACHER_TEXTS[lang].greeting
  }
  return TEACHER_TEXTS[lang].fallback
}

// ------------------------------------------------------------------ state ---
interface VoiceSocketData {
  id: number
  sessionID: string
  channelID: string
}

type VoiceSocket = ServerWebSocket<VoiceSocketData>
const sockets = new Set<VoiceSocket>()
const channelLease = createVoiceChannelLease()
const config = {
  sttEngine: "local" as "local" | "cloud",
  sttLang: "en" as "en" | "ar" | "auto",
  voice: "M1",
  steps: 5,
  speed: 1.05,
  autoCorrect: true,
  autoSpeak: true,
  draftMode: false,
  gpu: true,
}
let stt: JsonLineWorker | null = null
let cloud: JsonLineWorker | null = null
let cloudInfo: { provider: string | null; model: string | null; hasKey: boolean } = {
  provider: null,
  model: null,
  hasKey: Boolean(process.env[cloudCfg.apiKeyEnv]),
}
let nextTtsId = 1
const activeTts = new Map<number, {
  startedAt: number
  meta: any
  channelID: string | null
  sessionID?: string
  turnID?: string
  chunkIndex?: number
}>()
const cancelledTurns = createCancelledTurnRegistry()
const turnCompletions = createVoiceTurnCompletionTracker()

function isTurnCancelled(sessionId: string, turnId: string): boolean {
  return cancelledTurns.isCancelled(sessionId, turnId)
}

function hasActiveTurnJobs(sessionId: string, turnId: string): boolean {
  return [...activeTts.values()].some((job) => job.sessionID === sessionId && job.turnID === turnId)
}

function sendTurnComplete(sessionId: string, turnId: string, channelID: string, chunk?: number) {
  sendToChannel(channelID, { type: "tts-complete", turnId, ...(chunk === undefined ? {} : { chunk }) })
  setState("idle", channelID)
}

function cancelVoiceTurn(sessionId: string, turnId: string, reason = "interrupted"): number[] {
  cancelledTurns.cancel(sessionId, turnId)
  turnCompletions.cancel(sessionId, turnId)
  const ids = removeVoiceTurnJobs(activeTts, sessionId, turnId)
  for (const id of ids) {
    tts?.send({ type: "cancel", id })
  }
  const channelID = sessionMode?.sessionId === sessionId ? sessionMode.channelID : null
  if (channelID) {
    sendToChannel(channelID, { type: "tts-interrupted", ids, turnId, reason })
    setState(reason === "superseded" ? "thinking" : "idle", channelID)
  }
  log(`voice turn cancelled (${reason}): ${sessionId} / ${turnId}, native jobs=${ids.length}`)
  return ids
}
let turn: { t0: number; firstAudioMs: number | null } | null = null
const logLines: string[] = []
// M1 session attachment: set by a `session-listen` WS message from the app's
// voice pill. While attached, transcripts go to the real session instead of
// the scripted teacher, and teacher audio arrives via POST /voice/say.
let sessionMode: { sessionId: string; channelID: string; lang: "auto" | "en" | "ar" } | null = null
const BRIDGE_TOKEN = process.env.VOICE_BRIDGE_TOKEN ?? ""

function log(...parts: unknown[]) {
  const line = `${new Date().toISOString().slice(11, 19)} ${parts.map(String).join(" ")}`
  logLines.push(line)
  if (logLines.length > 60) logLines.shift()
  console.log(line)
}

function sendToAll(obj: Record<string, unknown>) {
  const data = JSON.stringify(obj)
  for (const ws of sockets) ws.send(data)
}

function sendToChannel(channelID: string | null | undefined, obj: Record<string, unknown>) {
  sendToVoiceChannel(sockets, channelID, obj)
}

function setState(
  state: "idle" | "listening" | "thinking" | "speaking",
  channelID: string | null | undefined = sessionMode?.channelID,
) {
  sendToChannel(channelID, { type: "state", state })
}

function ownsChannel(channelID: string): boolean {
  return channelLease.owns(channelID)
}

function sendSessionError(ws: VoiceSocket, message: string) {
  ws.send(JSON.stringify({ type: "session-error", message }))
}

function releaseChannelIfUnused(channelID: string) {
  if ([...sockets].some((socket) => socket.data.channelID === channelID)) return
  channelLease.release(channelID)
  if (sessionMode?.channelID === channelID) sessionMode = null
  for (const [id, entry] of activeTts) {
    if (entry.channelID !== channelID || id >= 900000) continue
    tts?.send({ type: "cancel", id })
    activeTts.delete(id)
  }
}

function fs() {
  return require("node:fs") as typeof import("node:fs")
}

function exists(path: string): boolean {
  try {
    return fs().existsSync(path)
  } catch {
    return false
  }
}

// ----------------------------------------------------------- local engine ---
function ensureStt() {
  if (stt) return
  const models: Record<string, string> = {}
  const modelsDir = NATIVE_MODELS
  const envSpec = process.env.VOICE_STT_MODELS
  if (envSpec) {
    for (const pair of envSpec.split(",")) {
      const [lang, path] = pair.split(":")
      if (lang && path) models[lang] = path
    }
  } else {
    const en = modelsDir + "/vosk-model-small-en-us-0.15"
    const arCandidates = ["vosk-model-ar-mgb2-0.4", "vosk-model-ar-0.22", "vosk-model-ar-0.22-linto-1.1.0", "vosk-model-small-ar-tn-0.1-linto"]
    if (exists(en)) models.en = en
    const ar = arCandidates.map((name) => modelsDir + "/" + name).find((candidate) => exists(candidate))
    if (ar) models.ar = ar
  }
  ensureNative()
  stt = native!.stt
  stt.send({ type: "config", models })
  log("Rust/Vosk STT worker ready; models:", Object.keys(models).join(",") || "none")
}

// -------------------------------------------------------- native backend ----
let native: ReturnType<typeof spawnNativeBackend> | null = null

function ensureNative() {
  if (native) return
  if (!exists(NATIVE_BIN)) {
    throw new Error("Rust voice sidecar is missing at " + NATIVE_BIN + ". Build packages/learning/native/voice first.")
  }
  native = spawnNativeBackend({
    binary: NATIVE_BIN,
    modelsDir: NATIVE_MODELS,
    libDir: runtimePaths.libDir,
    supertonicOnnx: `${NATIVE_MODELS}/supertonic3/onnx`,
    supertonicStyles: `${NATIVE_MODELS}/supertonic3/voice_styles`,
    cloudCfg,
    voice: config.voice,
    log,
    onStt: onSttMessage,
    onCloud: onCloudMessage,
    onTts: onTtsMessage,
  })
  log(`native sidecar spawned: ${NATIVE_BIN}`)
}

function onSttMessage(m: Record<string, any>) {
  if (m.type === "partial") {
    if (config.sttEngine === "local")
      sendToChannel(sessionMode?.channelID, { type: "stt-partial", text: m.text, lang: m.lang })
    return
  }
  if (m.type === "final") {
    if (config.sttEngine !== "local") return // stale final after engine switch
    acceptTranscript(String(m.text ?? ""), (m.lang ?? "en") as "en" | "ar", m.confidence, "local")
    return
  }
  if (m.type === "loaded") log("stt model loaded:", m.lang, `in ${m.load_s}s`)
  if (m.type === "error") log("STT-ERROR", m.message)
}

// ----------------------------------------------------------- cloud engine ---
function ensureCloudStt() {
  if (cloud) return
  ensureNative()
  cloud = native!.cloud
  cloud.send({ type: "config", ...cloudCfg, hasKey: Boolean(process.env[cloudCfg.apiKeyEnv]) })
  log("Rust cloud STT worker ready (" + cloudCfg.provider + " / " + cloudCfg.model + ")")
}

function onCloudMessage(m: Record<string, any>) {
  if (m.type === "ready") {
    cloudInfo = { provider: m.provider, model: m.model, hasKey: Boolean(m.hasKey) }
    sendToAll({ type: "cloud-info", ...cloudInfo })
    if (!m.hasKey && m.provider !== "mock") {
      log("cloud engine has no API key — will fall back to local on first use")
    }
    return
  }
  if (m.type === "info") return // rtt telemetry, reserved for HUD
  if (m.type === "final") {
    if (config.sttEngine !== "cloud") return // stale final after engine switch
    acceptTranscript(String(m.text ?? ""), (m.lang ?? "en") as "en" | "ar", m.confidence, "cloud")
    return
  }
  if (m.type === "error") {
    if (m.kind === "cloud-fallback") {
      log("cloud STT failed:", m.message, "→ falling back to local engine")
      config.sttEngine = "local"
      sendToAll({
        type: "config",
        config,
        notice: `cloud STT failed (${String(m.message).slice(0, 120)}) — switched to local engine`,
      })
    } else {
      log("STT-CLOUD-ERROR", m.message)
    }
  }
}

// ---------------------------------------------------- transcript pipeline ---
function acceptTranscript(
  raw: string,
  lang: "auto" | "en" | "ar",
  confidence: unknown,
  engine: "local" | "cloud",
) {
  const corrected = config.autoCorrect ? correctTranscript(raw, lang) : { corrected: raw, corrections: [] }
  sendToChannel(sessionMode?.channelID, {
    type: "stt-final",
    raw,
    corrected: corrected.corrected,
    corrections: corrected.corrections,
    lang,
    confidence,
    engine,
  })
  if (sessionMode) {
    // Attached to a real app session: hand the transcript to the voice pill.
    // Draft mode leaves the submit decision to the user (send / re-record /
    // discard), so the HUD stays "listening" instead of flipping to thinking.
    turn = { t0: Date.now(), firstAudioMs: null }
    if (!config.draftMode) setState("thinking")
    sendToChannel(sessionMode.channelID, {
      type: "session-student",
      sessionId: sessionMode.sessionId,
      text: corrected.corrected,
      raw,
      lang,
    })
    log(
      "student transcript received for attached session (lang=" + lang + ", chars=" + corrected.corrected.length + ")",
    )
    return
  }
  handleStudent(
    corrected.corrected,
    lang === "ar" ? "ar" : "en",
    engine === "cloud" ? "stt-cloud" : "stt",
  )
}

function handleStudent(
  text: string,
  lang: "en" | "ar",
  source: "stt" | "stt-cloud" | "typed" | "inject",
  channelID: string | null | undefined = sessionMode?.channelID,
) {
  turn = { t0: Date.now(), firstAudioMs: null }
  setState("thinking", channelID)
  sendToChannel(channelID, { type: "student-accepted", text, lang, source })
  const reply = pickReply(text, lang)
  log("student transcript accepted (source=" + source + ", lang=" + lang + ", chars=" + text.length + ")")
  void streamTeacher(reply, lang, channelID)
}

function dispatchChunk(
  text: string,
  lang: "en" | "ar",
  channelID: string | null | undefined = sessionMode?.channelID,
  turn?: { turnID: string; chunkIndex: number },
) {
  if (turn && sessionMode && isTurnCancelled(sessionMode.sessionId, turn.turnID)) return
  const segments = renderSpeechText(text, { language: lang, baseSpeed: config.speed })
    .map((segment) => ({ ...segment, text: speakableForm(segment.text, lang) }))
    .filter((segment) => segment.text.length > 0)
  if (!segments.length) return

  const displayID = nextTtsId++
  setState("speaking", channelID)
  sendToChannel(channelID, {
    type: "teacher-chunk",
    id: displayID,
    text,
    lang,
    ...(turn ? { turnId: turn.turnID, chunk: turn.chunkIndex } : {}),
  })
  for (const segment of segments) {
    if (turn && sessionMode && isTurnCancelled(sessionMode.sessionId, turn.turnID)) return
    const id = nextTtsId++
    activeTts.set(id, {
      startedAt: Date.now(),
      meta: { pauseAfterMs: segment.pauseAfterMs },
      channelID: channelID ?? null,
      ...(turn && sessionMode ? { sessionID: sessionMode.sessionId, turnID: turn.turnID, chunkIndex: turn.chunkIndex } : {}),
    })
    tts?.send({
      type: "synth",
      id,
      text: segment.text,
      lang,
      steps: config.steps,
      speed: segment.speed,
    })
  }
}

async function streamTeacher(
  text: string,
  lang: "en" | "ar",
  channelID: string | null | undefined = sessionMode?.channelID,
) {
  const chunker = new StreamingChunker({ maxChars: 220 })
  const tokens = text.split(/(\s+)/)
  for (const tok of tokens) {
    for (const chunk of chunker.push(tok)) dispatchChunk(chunk, lang, channelID)
    await sleep(90)
  }
  for (const chunk of chunker.flush()) dispatchChunk(chunk, lang, channelID)
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

// --------------------------------------------------------- tts worker -------
let tts: JsonLineWorker | null = null
const audioRenderer = createRenderAudioCoordinator({
  send(message) {
    ensureTts()
    tts?.send(message)
  },
})

function ensureTts() {
  if (tts) return
  ensureNative()
  tts = native!.tts
  tts.send({ type: "config", voice: config.voice, gpu: config.gpu, threads: 2 })
  log("Rust/Supertonic-3 TTS worker ready")
}

function onTtsMessage(m: Record<string, any>) {
  if (audioRenderer.handle(m)) return
  if (m.type === "ready") {
    log(`tts ready: sample_rate=${m.sample_rate} voice=${m.voice}`)
    sendToAll({ type: "tts-ready", sampleRate: m.sample_rate, voice: m.voice })
    cacheStudentQuestions()
    return
  }
  if (m.type === "tts-meta") {
    const entry = activeTts.get(m.id)
    if (!entry || entry.meta?.cache) return
    entry.meta = { ...(entry.meta ?? {}), ...m }
    sendToChannel(entry.channelID, {
      ...m,
      ...(entry.turnID ? { turnId: entry.turnID, chunk: entry.chunkIndex } : {}),
    })
    return
  }
  if (m.type === "tts-audio") {
    const entry = activeTts.get(m.id)
    if (!entry) return
    if (entry.meta?.cache) {
      cacheAudio[m.id] = cacheAudio[m.id] ? b64FromConcat(cacheAudio[m.id], m.b64) : m.b64
      return
    }
    if (turn && turn.firstAudioMs === null && m.id < 900000) {
      turn.firstAudioMs = Date.now() - turn.t0
      sendToChannel(entry.channelID, {
        type: "metrics",
        firstAudioMs: turn.firstAudioMs,
        label: "student-final → first TTS audio",
      })
      log(`first-audio latency: ${turn.firstAudioMs}ms`)
    }
    sendToChannel(entry.channelID, {
      ...m,
      ...(entry.turnID ? { turnId: entry.turnID, chunk: entry.chunkIndex } : {}),
    })
    return
  }
  if (m.type === "tts-done" || m.type === "tts-cancelled") {
    const entry = activeTts.get(m.id)
    if (!entry) return
    activeTts.delete(m.id)
    if (entry.meta?.cache) {
      writeCacheWav(m.id, entry.meta.cacheName, entry.meta.sample_rate ?? 44100)
      return
    }
    const turnMetadata = entry.turnID ? { turnId: entry.turnID, chunk: entry.chunkIndex } : {}
    sendToChannel(entry.channelID, { ...m, ...turnMetadata })

    const pauseAfterMs = Number(entry.meta?.pauseAfterMs ?? 0)
    if (pauseAfterMs > 0) {
      sendToChannel(entry.channelID, { type: "tts-pause", durationMs: pauseAfterMs, ...turnMetadata })
    }

    if (entry.sessionID && entry.turnID) {
      if (turnCompletions.jobsDrained(
        entry.sessionID,
        entry.turnID,
        hasActiveTurnJobs(entry.sessionID, entry.turnID),
      )) {
        sendTurnComplete(entry.sessionID, entry.turnID, entry.channelID!, entry.chunkIndex)
      }
      return
    }

    // Legacy/demo speech has no LLM turn ID, so retain its channel-level
    // completion behavior without letting it complete an app-owned turn.
    if (entry.channelID && ![...activeTts.values()].some((item) => item.channelID === entry.channelID)) {
      sendToChannel(entry.channelID, { type: "tts-complete" })
      setState("idle", entry.channelID)
    }
    return
  }
  if (m.type === "error") log("TTS-ERROR", m.message)
}

// ------------------------------------------------------------- tts helpers ---
const cacheAudio: Record<number, string> = {}

function b64FromConcat(a: string, b: string): string {
  const ab = Buffer.from(a, "base64")
  const bb = Buffer.from(b, "base64")
  return Buffer.concat([ab, bb]).toString("base64")
}

function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write("WAVE", 8)
  header.write("fmt ", 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write("data", 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

function writeCacheWav(id: number, name: string, sampleRate: number) {
  const b64 = cacheAudio[id]
  delete cacheAudio[id]
  if (!b64) return
  const pcm = Buffer.from(b64, "base64")
  try {
    fs().mkdirSync(CACHE_DIR, { recursive: true })
    fs().writeFileSync(`${CACHE_DIR}/${name}.wav`, pcmToWav(pcm, sampleRate))
    log(`cache written: ${name}.wav (${(pcm.length / 2 / sampleRate).toFixed(1)}s)`)
  } catch (e) {
    log("cache write failed", String(e))
  }
}

function cacheStudentQuestions() {
  const jobs: { id: number; text: string; lang: "en" | "ar"; name: string }[] = [
    { id: 900001, text: "What is photosynthesis and why is it important?", lang: "en", name: "student-en" },
    { id: 900002, text: "ما هو البناء الضوئي ولماذا هو مهم؟", lang: "ar", name: "student-ar" },
  ]
  fs().mkdirSync(CACHE_DIR, { recursive: true })
  for (const job of jobs) {
    if (exists(`${CACHE_DIR}/${job.name}.wav`)) continue
    activeTts.set(job.id, { startedAt: Date.now(), meta: { cache: true, cacheName: job.name }, channelID: null })
    tts?.send({ type: "synth", id: job.id, text: job.text, lang: job.lang, steps: config.steps, speed: config.speed })
  }
}

function bargeIn(channelID: string | null | undefined = sessionMode?.channelID) {
  if (!channelID) return
  const ids: number[] = []
  for (const [id, entry] of activeTts) {
    if (id >= 900000 || entry.channelID !== channelID) continue
    ids.push(id)
    tts?.send({ type: "cancel", id })
    activeTts.delete(id)
  }
  sendToChannel(channelID, { type: "tts-interrupted", ids })
  setState("idle", channelID)
  log("barge-in: TTS queue cancelled for active channel")
}

// -------------------------------------------------------------------- http ---
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".md": "text/plain; charset=utf-8",
}

function serveFile(path: string): Response | null {
  try {
    if (!exists(path)) return null
    const ext = path.slice(path.lastIndexOf("."))
    const body = fs().readFileSync(path)
    return new Response(body, { headers: { "content-type": MIME[ext] ?? "application/octet-stream" } })
  } catch {
    return null
  }
}

let wsSeq = 0

Bun.serve<VoiceSocketData>({
  hostname: HOST,
  port: PORT,
  async fetch(req, server) {
    const url = new URL(req.url)
    if (url.pathname === "/voice/ws") {
      const sessionProvided = url.searchParams.has("session")
      const sessionID = url.searchParams.get("session") ?? ""
      const channelID = url.searchParams.get("channel") ?? ""
      if (!isValidBridgeToken(BRIDGE_TOKEN, url.searchParams.get("bridge")) || !sessionProvided || !channelID.trim()) {
        return new Response("gateway authentication required", { status: 401 })
      }
      const ok = server.upgrade(req, {
        data: { id: wsSeq++, sessionID, channelID },
      })
      if (ok) return new Response(null, { status: 101 })
      return new Response("upgrade failed", { status: 400 })
    }
    if (url.pathname === "/healthz" || url.pathname === "/voice/healthz") return new Response("ok")
    if (url.pathname === "/voice/render-audio" && req.method === "POST") {
      if (!isValidBridgeToken(BRIDGE_TOKEN, req.headers.get("x-voice-bridge"))) {
        return new Response("bridge authentication required", { status: 401 })
      }
      const reader = req.body?.getReader()
      if (!reader) return new Response("request body required", { status: 400 })
      const bodyChunks: Uint8Array[] = []
      let bodyBytes = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (!value) continue
          bodyBytes += value.byteLength
          if (bodyBytes > 16 * 1024) {
            await reader.cancel()
            return new Response("request body exceeds 16 KiB", { status: 413 })
          }
          bodyChunks.push(value)
        }
      } finally {
        reader.releaseLock()
      }
      let body: { text?: unknown; lang?: unknown; steps?: unknown; speed?: unknown } | null = null
      try {
        const bytes = new Uint8Array(bodyBytes)
        let offset = 0
        for (const chunk of bodyChunks) {
          bytes.set(chunk, offset)
          offset += chunk.byteLength
        }
        body = JSON.parse(new TextDecoder().decode(bytes))
      } catch {
        return new Response("invalid JSON body", { status: 400 })
      }
      const text = typeof body?.text === "string" ? body.text.trim() : ""
      if (!text) return new Response("text required", { status: 400 })
      if (text.length > 4_000) return new Response("text exceeds the audio render limit", { status: 413 })

      const lang = body?.lang === "ar" || /[\u0600-\u06FF]/.test(text) ? "ar" : "en"
      const steps =
        typeof body?.steps === "number" && Number.isFinite(body.steps)
          ? Math.max(3, Math.min(10, Math.round(body.steps)))
          : config.steps
      const speed =
        typeof body?.speed === "number" && Number.isFinite(body.speed)
          ? Math.max(0.5, Math.min(2, body.speed))
          : config.speed

      try {
        const rendered = await audioRenderer.render({
          text,
          lang,
          steps,
          speed,
          signal: req.signal,
        })
        const wav = pcmToWav(rendered.pcm, rendered.sampleRate)
        const wavBody = new ArrayBuffer(wav.byteLength)
        new Uint8Array(wavBody).set(wav)
        return new Response(wavBody, {
          headers: {
            "content-type": "audio/wav",
            "content-length": String(wav.length),
            "cache-control": "no-store",
          },
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const status = message.includes("timed out") ? 504 : 502
        return Response.json({ error: message }, { status })
      }
    }
    if (url.pathname === "/voice/complete" && req.method === "POST") {
      if (!isValidBridgeToken(BRIDGE_TOKEN, req.headers.get("x-voice-bridge"))) {
        return new Response("bridge authentication required", { status: 401 })
      }
      const body = (await req.json().catch(() => null)) as {
        sessionId?: unknown
        turnId?: unknown
      } | null
      const sessionId = typeof body?.sessionId === "string" ? body.sessionId : ""
      const turnId = typeof body?.turnId === "string" ? body.turnId : ""
      if (!sessionId || !turnId || turnId.length > 128) {
        return new Response("sessionId and turnId are required", { status: 400 })
      }
      if (!sessionMode || sessionMode.sessionId !== sessionId) {
        return Response.json({ ok: false, reason: "session not attached" }, { status: 409 })
      }
      if (isTurnCancelled(sessionId, turnId)) {
        return Response.json({ ok: false, reason: "turn cancelled", turnId }, { status: 409 })
      }
      const hasJobs = hasActiveTurnJobs(sessionId, turnId)
      const completed = turnCompletions.request(sessionId, turnId, hasJobs)
      if (completed) {
        sendTurnComplete(sessionId, turnId, sessionMode.channelID)
      }
      return Response.json({ ok: true, completed, pending: !completed && hasJobs, turnId })
    }
    if (url.pathname === "/voice/interrupt" && req.method === "POST") {
      if (!isValidBridgeToken(BRIDGE_TOKEN, req.headers.get("x-voice-bridge"))) {
        return new Response("bridge authentication required", { status: 401 })
      }
      const body = (await req.json().catch(() => null)) as {
        sessionId?: unknown
        turnId?: unknown
        reason?: unknown
      } | null
      const sessionId = typeof body?.sessionId === "string" ? body.sessionId : ""
      const turnId = typeof body?.turnId === "string" ? body.turnId : ""
      const reason = typeof body?.reason === "string" ? body.reason.slice(0, 40) : "interrupted"
      if (!sessionId || !turnId || turnId.length > 128) {
        return new Response("sessionId and turnId are required", { status: 400 })
      }
      if (!sessionMode || sessionMode.sessionId !== sessionId) {
        return Response.json({ ok: false, reason: "session not attached" }, { status: 409 })
      }
      const cancelled = cancelVoiceTurn(sessionId, turnId, reason)
      return Response.json({ ok: true, cancelled: cancelled.length, turnId })
    }
    if (url.pathname === "/voice/say" && req.method === "POST") {
      // Session bridge ingest: the main server forwards completed teacher
      // sentences here so the real LLM reply is spoken by the same TTS path.
      if (!isValidBridgeToken(BRIDGE_TOKEN, req.headers.get("x-voice-bridge"))) {
        return new Response("bridge authentication required", { status: 401 })
      }
      const body = (await req.json().catch(() => null)) as {
        text?: unknown
        lang?: unknown
        sessionId?: unknown
        turnId?: unknown
        chunk?: unknown
      } | null
      const text = typeof body?.text === "string" ? body.text.trim() : ""
      const lang = body?.lang === "ar" ? "ar" : "en"
      const sessionId = typeof body?.sessionId === "string" ? body.sessionId : ""
      const turnId = typeof body?.turnId === "string" ? body.turnId : ""
      const chunk = Number.isSafeInteger(body?.chunk) && Number(body?.chunk) >= 0 ? Number(body?.chunk) : 0
      if (!text) return new Response("text required", { status: 400 })
      if (!sessionId || !turnId || turnId.length > 128) {
        return new Response("sessionId and turnId are required", { status: 400 })
      }
      if (!config.autoSpeak) return Response.json({ ok: true, skipped: true, reason: "auto-speak disabled" })
      if (!sessionMode || sessionId !== sessionMode.sessionId) {
        // Only the currently attached app session may send teacher audio.
        return Response.json({ ok: false, reason: "session not attached" }, { status: 409 })
      }
      if (isTurnCancelled(sessionId, turnId)) {
        return Response.json({ ok: false, reason: "turn cancelled", turnId }, { status: 409 })
      }
      ensureTts()
      setState("speaking", sessionMode.channelID)
      dispatchChunk(text, lang, sessionMode.channelID, { turnID: turnId, chunkIndex: chunk })
      return Response.json({ ok: true, lang, turnId, chunk })
    }
    if (url.pathname.startsWith("/cache/")) {
      const name = url.pathname.slice("/cache/".length).replace(/[^a-zA-Z0-9.-]/g, "")
      return serveFile(`${CACHE_DIR}/${name}`) ?? new Response("not cached yet", { status: 404 })
    }
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return serveFile(`${PKG}/web/index.html`) ?? new Response("missing web/index.html", { status: 500 })
    }
    // Demo UI under the /voice/* mount (main-server proxy keeps this prefix).
    if (url.pathname === "/voice" || url.pathname === "/voice/" || url.pathname === "/voice/index.html") {
      return serveFile(`${PKG}/web/index.html`) ?? new Response("missing web/index.html", { status: 500 })
    }
    if (url.pathname.startsWith("/voice/")) {
      const file = serveFile(`${PKG}/web${url.pathname.slice("/voice".length)}`)
      if (file) return file
    }
    const file = serveFile(`${PKG}/web${url.pathname}`)
    if (file) return file
    return new Response("not found", { status: 404 })
  },
  websocket: {
    open(ws: VoiceSocket) {
      sockets.add(ws)
      ws.send(
        JSON.stringify({
          type: "hello",
          config,
          cloud: cloudInfo,
        }),
      )
      log(`client connected (#${wsSeq})`)
    },
    close(ws: VoiceSocket) {
      sockets.delete(ws)
      releaseChannelIfUnused(ws.data.channelID)
    },
    message(ws: VoiceSocket, msg) {
      if (msg instanceof ArrayBuffer || ArrayBuffer.isView(msg)) {
        if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
          sendSessionError(ws, "Another voice session currently owns the microphone.")
          return
        }
        ensureStt()
        ensureTts()
        if (config.sttEngine === "cloud") ensureCloudStt()
        const bytes = msg instanceof ArrayBuffer
          ? new Uint8Array(msg)
          : ArrayBuffer.isView(msg)
            ? new Uint8Array(msg.buffer, msg.byteOffset, msg.byteLength)
            : new Uint8Array(0)
        const b64 = Buffer.from(bytes).toString("base64")
        const worker = config.sttEngine === "cloud" ? cloud : stt
        worker?.send({ type: "audio", b64, lang: config.sttLang })
        return
      }
      let m: Record<string, any>
      try {
        m = JSON.parse(String(msg))
      } catch {
        return
      }
      if (typeof m.sessionId === "string" && m.sessionId !== ws.data.sessionID) {
        sendSessionError(ws, "The requested session does not match this authenticated voice ticket.")
        return
      }
      switch (m.type) {
        case "voice-config": {
          if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
            sendSessionError(ws, "Attach this socket to its authenticated session before changing voice settings.")
            return
          }
          ensureStt()
          ensureTts()
          const engineChanged = m.sttEngine && m.sttEngine !== config.sttEngine
          const ttsConfigChanged =
            (typeof m.voice === "string" && m.voice !== config.voice) ||
            (typeof m.gpu === "boolean" && m.gpu !== config.gpu)
          if (m.sttEngine === "local" || m.sttEngine === "cloud") config.sttEngine = m.sttEngine
          if (m.sttLang === "auto" || m.sttLang === "en" || m.sttLang === "ar") config.sttLang = m.sttLang
          if (Number.isFinite(Number(m.steps))) config.steps = Math.min(10, Math.max(3, Number(m.steps)))
          if (Number.isFinite(Number(m.speed))) config.speed = Math.min(2, Math.max(0.5, Number(m.speed)))
          if (typeof m.voice === "string" && /^[A-Z][0-9]$/.test(m.voice)) config.voice = m.voice
          if (typeof m.autoCorrect === "boolean") config.autoCorrect = m.autoCorrect
          if (typeof m.autoSpeak === "boolean") config.autoSpeak = m.autoSpeak
          if (typeof m.draftMode === "boolean") config.draftMode = m.draftMode
          if (typeof m.gpu === "boolean") config.gpu = m.gpu
          stt?.send({ type: "reset" })
          if (engineChanged && config.sttEngine === "cloud") {
            ensureCloudStt()
            cloud?.send({ type: "reset" })
          }
          if (ttsConfigChanged) {
            ensureTts()
            tts?.send({ type: "config", voice: config.voice, gpu: config.gpu, threads: 2 })
          }
          sendToChannel(ws.data.channelID, { type: "config", config, cloud: cloudInfo })
          log("config:", JSON.stringify(config))
          break
        }
        case "mic-active": {
          if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
            sendSessionError(ws, "This voice session does not own the active microphone.")
            return
          }
          setState(m.active ? "listening" : "idle", ws.data.channelID)
          break
        }
        case "stt-flush":
          if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
            sendSessionError(ws, "This voice session does not own the active microphone.")
            return
          }
          ;(config.sttEngine === "cloud" ? cloud : stt)?.send({ type: "flush" })
          break
        case "stt-inject": {
          if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
            sendSessionError(ws, "This voice session does not own the active microphone.")
            return
          }
          // Perfect-STT simulation (no mic): text enters as if recognized.
          const lang = (m.lang ?? "en") as "en" | "ar"
          acceptTranscript(String(m.text), lang, 1, config.sttEngine)
          break
        }
        case "session-listen": {
          const requestedSessionID = String(m.sessionId ?? "")
          if (requestedSessionID !== ws.data.sessionID) {
            sendSessionError(ws, "The requested session does not match this authenticated voice ticket.")
            return
          }
          if (!channelLease.acquire(ws.data.channelID)) {
            sendSessionError(ws, "Another voice session is active. Stop it before attaching this session.")
            return
          }
          // "auto" passes through so the sidecar dual-feeds every configured
          // model (Arabic mid-English code-switching).
          const lang = m.lang === "ar" || m.lang === "en" || m.lang === "auto" ? m.lang : "en"
          sessionMode = { sessionId: ws.data.sessionID, channelID: ws.data.channelID, lang }
          sendToChannel(ws.data.channelID, { type: "session-listening", sessionId: sessionMode.sessionId, lang })
          log(`session mode ON: ${sessionMode.sessionId} (${lang}) — scripted teacher disabled`)
          break
        }
        case "session-listen-off": {
          if (sessionMode?.channelID === ws.data.channelID) {
            bargeIn(ws.data.channelID)
            sessionMode = null
            channelLease.release(ws.data.channelID)
          }
          sendToChannel(ws.data.channelID, { type: "session-listening", sessionId: null })
          log("session mode OFF — scripted teacher restored")
          break
        }
        case "student-final":
          if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
            sendSessionError(ws, "This voice session is not attached.")
            return
          }
          handleStudent(String(m.text), (m.lang ?? "en") as "en" | "ar", m.source ?? "typed", ws.data.channelID)
          break
        case "barge-in":
          bargeIn(ws.data.channelID)
          break
        case "speak-request": {
          if (!ownsChannel(ws.data.channelID) || sessionMode?.channelID !== ws.data.channelID) {
            sendSessionError(ws, "This voice session is not attached.")
            return
          }
          ensureTts()
          // App-driven TTS (Hear button / auto-speak bridge): synth arbitrary
          // text through the same supertonic-3 chunked pipeline.
          const speakText = String(m.text ?? "").trim()
          if (speakText) {
            ensureTts()
            void streamTeacher(speakText, (m.lang === "ar" ? "ar" : "en") as "en" | "ar", ws.data.channelID)
          }
          break
        }
        case "speak-cancel":
          bargeIn(ws.data.channelID)
          break
        case "get-log":
          ws.send(JSON.stringify({ type: "log", lines: logLines }))
          break
        default:
          break
      }
    },
  },
})

log(
  `voice gateway on http://localhost:${PORT} (M0 demo, Rust backend, STT engine=${config.sttEngine})`,
)
