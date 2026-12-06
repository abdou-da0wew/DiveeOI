// DiveeOI scientific benchmark — Voice Mode
// Three measurement classes, all against real repo code / the real running gateway:
//   1. StreamingChunker microbenchmark (packages/voice/src/chunker.ts) — the real
//      transcript chunking path used by streamTeacher().
//   2. correctTranscript microbenchmark (packages/voice/src/autocorrect.ts) —
//      real ASR-typical noisy EN/AR strings.
//   3. Live TTS end-to-end against the running gateway (127.0.0.1:4747):
//      POST /voice/say -> WS events (teacher-chunk, tts-ready, audio URL) ->
//      audio fetch. Measures synthesis wall time and audio seconds produced.
//
// Run: bun reports/scientific-research/benchmarks/bench-voice.ts   (from repo root)
// Out: reports/scientific-research/benchmarks/results/bench-voice.json
import { StreamingChunker } from "../../../packages/voice/src/chunker"
import { correctTranscript } from "../../../packages/voice/src/autocorrect"
import { writeFileSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

const PORT = Number(process.env.VOICE_PORT ?? 4747)
const BASE = `http://127.0.0.1:${PORT}`
const WS_PATH = "/voice/ws"

function memAvailableMB(): number {
  try {
    for (const line of readFileSync("/proc/meminfo", "utf8").split("\n")) {
      if (line.startsWith("MemAvailable:")) return Math.round(parseInt(line.split(/\s+/)[1]) / 1024)
    }
  } catch {}
  return -1
}

async function gatewayUp(): Promise<boolean> {
  try {
    const r = await fetch(`${BASE}/healthz`, { signal: AbortSignal.timeout(4000) })
    return r.ok
  } catch { return false }
}

function median(xs: number[]): number {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}
function pct(xs: number[], p: number): number {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]
}

const out: any = { benchmark: "voice-mode", date: new Date().toISOString(), chunker: {}, autocorrect: {}, tts_e2e: { runs: [] } }

// ---------------------------------------------------------------- 1. chunker --
// Realistic streamed teacher dialogue (EN + AR), fed word-by-word like
// streamTeacher() does in packages/voice/src/server.ts.
const STREAM_TEXT = `Welcome to the adaptive learning session. Today we study how feedback control keeps a program stable on limited hardware. "هذا النظام يضبط الميزانيات تلقائيًا عندما تصبح الذاكرة المتاحة ضيقة، ويحافظ على استجابة الواجهة أثناء البث الصوتي." The detector reads /proc/meminfo and cgroup budgets, then selects a profile. If the storage is rotational, the SQLite cache is capped. "عند اكتشاف قرص صلب ميكانيكي، يُخفَّض حجم ذاكرة التخزين المؤقت لقاعدة البيانات إلى قيمة آمنة." Voice chunks are cut at sentence boundaries so the student hears natural pauses. The same governor throttles tool concurrency on busy machines. "كل هذا يحدث بدون تدخل المستخدم، ويُسجَّل في سجل التدقيق للمراجعة لاحقًا." That closes the loop between detection, decision, and adaptation.`
const WORDS = STREAM_TEXT.split(/\s+/)

{
  const pushLatencies: number[] = []
  let chunksTotal = 0
  let charsTotal = 0
  const ITER = 3
  const t0 = performance.now()
  for (let it = 0; it < ITER; it++) {
    const chunker = new StreamingChunker({ maxChars: 220 })
    for (const w of WORDS) {
      const s = performance.now()
      const emitted = chunker.push(w)
      pushLatencies.push(performance.now() - s)
      chunksTotal += emitted.length
      charsTotal += emitted.join("").length
    }
    chunksTotal += chunker.flush().length
  }
  const wallMs = performance.now() - t0
  out.chunker = {
    words_per_stream: WORDS.length, iterations: ITER,
    push_calls: pushLatencies.length,
    push_p50_ms: median(pushLatencies), push_p95_ms: pct(pushLatencies, 95), push_max_ms: Math.max(...pushLatencies),
    chunks_emitted_total: chunksTotal, chunk_chars_total: charsTotal,
    stream_wall_ms: wallMs,
    throughput_chars_per_sec: Math.round(charsTotal / (wallMs / 1000)),
  }
  console.log("chunker:", JSON.stringify(out.chunker))
}

// ------------------------------------------------------------- 2. autocorrect --
const NOISY: Array<{ lang: "en" | "ar"; raw: string }> = [
  { lang: "en", raw: "helo world this is a tset of the voise pipiline" },
  { lang: "en", raw: "recieve the mesage tommorow and open the setings menu" },
  { lang: "en", raw: "langauge learnig with realtime transcripshun" },
  { lang: "ar", raw: "السلام عليكم ورحمه الله وبركاته" },
  { lang: "ar", raw: "هذا نظام تعليم ذكي يستخدم الصوت والتحويل النصي" },
  { lang: "ar", raw: "الذكاء الاصطناعي يساعد الطالب علي التعلم بسرعه اكبر" },
]
{
  const latencies: number[] = []
  let corrections = 0
  const REPS = 50
  for (let r = 0; r < REPS; r++) {
    for (const item of NOISY) {
      const s = performance.now()
      const res = correctTranscript(item.raw, item.lang)
      latencies.push(performance.now() - s)
      corrections += res.corrections.length
    }
  }
  out.autocorrect = {
    inputs: NOISY.length, reps: REPS, calls: latencies.length,
    p50_ms: median(latencies), p95_ms: pct(latencies, 95), max_ms: Math.max(...latencies),
    corrections_total: corrections, corrections_per_call_mean: corrections / latencies.length,
  }
  console.log("autocorrect:", JSON.stringify(out.autocorrect))
}

// ------------------------------------------------------------- 3. TTS E2E ---
// Defensive against a fragile/loaded gateway: health-check + memory gate
// before the section and between runs; abort the section if the gateway dies.
const SENTENCES = [
  { lang: "en", text: "The adaptive manager shrinks the memory budgets when the machine reports low available memory." },
  { lang: "en", text: "Voice chunks are cut at sentence boundaries so the student hears natural pauses." },
  { lang: "ar", text: "التعلم التكيفي يحسّن الأداء على الأجهزة المحدودة الموارد من خلال ضبط الميزانيات تلقائيًا." },
]

let ttsBlocked: string | null = null
if (!(await gatewayUp())) ttsBlocked = `gateway /healthz not responding on port ${PORT}`
else if (memAvailableMB() !== -1 && memAvailableMB() < 1200) ttsBlocked = `low memory: ${memAvailableMB()} MB available (guard: 1200 MB)`
out.tts_e2e.blocked_reason = ttsBlocked

function wavSeconds(buf: ArrayBuffer): number | null {
  try {
    const v = new DataView(buf)
    if (v.getUint32(0, false) !== 0x52494646) return null // "RIFF"
    const sampleRate = v.getUint32(24, true)
    const byteRate = v.getUint32(28, true)
    const dataSizeIdx = buf.byteLength - 4
    // walk chunks to find "data"
    let off = 12
    while (off + 8 <= buf.byteLength) {
      const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3))
      const size = v.getUint32(off + 4, true)
      if (id === "data") return size / byteRate
      off += 8 + size + (size % 2)
    }
    void dataSizeIdx; void sampleRate
    return null
  } catch { return null }
}

async function ttsRun(item: { lang: string; text: string }, idx: number): Promise<any> {
  const events: any[] = []
  const t_post0 = performance.now()
  let audioUrl: string | null = null
  let audioAt: number | null = null
  let audioLastAt: number | null = null
  let sampleRate: number | null = null
  let audioField: string | null = null
  const audioChunks: string[] = []
  // WS listener for the whole run
  const wsUrls = [`ws://127.0.0.1:${PORT}${WS_PATH}`]
  let ws: WebSocket | null = null
  for (const u of wsUrls) {
    try {
      ws = new WebSocket(u)
      await new Promise<void>((res, rej) => { ws!.onopen = () => res(); ws!.onerror = () => rej(new Error("ws " + u)); setTimeout(() => rej(new Error("ws timeout")), 3000) })
      break
    } catch { ws = null }
  }
  let idleAt: number | null = null
  let sawSpeaking = false
  let binFrames = 0
  let binBytes = 0
  let doneSeen = false
  if (ws) {
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") {
        // binary WS frame: raw PCM/audio bytes
        const size = (ev.data as any)?.byteLength ?? (ev.data as any)?.size ?? 0
        binFrames++
        binBytes += size
        if (audioAt === null) audioAt = performance.now() - t_post0
        audioLastAt = performance.now() - t_post0
        if (events.length < 60) events.push({ t: audioLastAt, type: "tts-audio-bin", bytes: size })
        return
      }
      let m: any = null
      try { m = JSON.parse(ev.data) } catch { return }
      if (!m) return
      const big = ev.data.length
      if (m.type === "tts-audio") {
        if (audioAt === null) {
          audioAt = performance.now() - t_post0
          audioField = ["audio", "data", "chunk", "b64", "base64", "wav", "pcm"].find((k) => typeof m[k] === "string") ?? null
          if (!audioField) events.push({ t: audioAt, note: "tts-audio keys: " + Object.keys(m).join(",") })
        }
        audioLastAt = performance.now() - t_post0
        if (audioField && typeof m[audioField] === "string") audioChunks.push(m[audioField])
        if (events.length < 60) events.push({ t: audioLastAt, type: "tts-audio", jsonBytes: big, b64Chars: audioField ? String(m[audioField]).length : -1 })
        return
      }
      if (m.type === "tts-done") doneSeen = true
      events.push({ t: performance.now() - t_post0, type: m.type, id: m.id, state: m.state })
      if (m.type === "tts-ready") { sampleRate = m.sample_rate ?? sampleRate; events.push({ t: performance.now() - t_post0, marker: "tts-ready", sampleRate }) }
      if (m.type === "tts-meta") sampleRate = m.sample_rate ?? sampleRate
      if (m.type === "state" && m.state === "speaking") sawSpeaking = true
      if (m.type === "teacher-chunk") sawSpeaking = true
      if (m.type === "state" && m.state === "idle" && sawSpeaking && idleAt === null) idleAt = performance.now() - t_post0
      const flat = ev.data
      const found = flat.match(/\/cache\/[A-Za-z0-9._-]+/)
      if (found && !audioUrl) { audioUrl = found[0]; audioAt = performance.now() - t_post0 }
    }
  } else {
    events.push({ note: "websocket unavailable at " + WS_PATH })
  }

  const resp = await fetch(`${BASE}/voice/say`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: item.text, lang: item.lang }),
  })
  const postDone = performance.now() - t_post0
  const postBody = await resp.json().catch(() => null)

  // wait for audio frames or state->idle (or timeout)
  const deadline = performance.now() + 25000
  while (performance.now() < deadline && audioAt === null && idleAt === null) await new Promise((r) => setTimeout(r, 120))
  // drain trailing audio frames: stop after 2.5s of no new frames or tts-done
  if (audioAt !== null) {
    while (performance.now() - t_post0 < 25000 && !doneSeen && performance.now() - t_post0 - (audioLastAt ?? 0) < 2500) await new Promise((r) => setTimeout(r, 150))
  }
  let audioBytes = binBytes, seconds = null, fetchMs = null, decoded: "wav" | "pcm" | "none" = binFrames ? "pcm" : "none"
  let totalB64Chars = 0
  {
    // authoritative size from counted base64 payload chars (decode skipped:
    // Bun Buffer decode of the joined stream measured short in earlier runs)
    totalB64Chars = audioChunks.reduce((a, c) => a + c.length, 0)
    if (totalB64Chars && sampleRate) {
      const bytes = Math.floor((totalB64Chars * 3) / 4)
      audioBytes += bytes
      seconds = bytes / (sampleRate * 2) // 16-bit mono PCM @ 44.1 kHz
      decoded = "pcm"
    }
  }
  if (audioUrl) {
    const f0 = performance.now()
    const r2 = await fetch(`${BASE}${audioUrl}`)
    const buf = await r2.arrayBuffer()
    fetchMs = performance.now() - f0
    audioBytes = buf.byteLength
    seconds = wavSeconds(buf)
    decoded = "wav"
  } else if (audioChunks.length) {
    const t0 = performance.now()
    fetchMs = performance.now() - t0
  }
  try { ws?.close() } catch {}
  const readyMs = audioAt ?? idleAt
  const synthEnd = audioLastAt ?? readyMs
  const run = {
    idx, lang: item.lang, text: item.text.slice(0, 50), http_status: resp.status, post_body: postBody,
    post_ms: postDone, audio_url: audioUrl, audio_ready_ms: readyMs, audio_last_frame_ms: audioLastAt, state_idle_ms: idleAt,
    synth_done_ms: synthEnd, sample_rate: sampleRate, decoded,
    audio_fetch_ms: fetchMs, audio_bytes: audioBytes, audio_seconds: seconds,
    tts_ready_ms: events.find((e) => e.marker === "tts-ready")?.t ?? null,
    synth_realtime_factor: seconds && synthEnd ? seconds / ((synthEnd - postDone) / 1000) : null,
    audio_field: audioField, frames_text_b64: audioChunks.length, frames_binary: binFrames, tts_done_seen: doneSeen,
    total_b64_chars: totalB64Chars,
    ws_events: events.slice(0, 60),
  }
  console.log(`tts #${idx} ${item.lang}: post=${postDone.toFixed(0)}ms tts-ready=${(run.tts_ready_ms ?? -1).toFixed(0)}ms audio1st=${(readyMs ?? -1).toFixed(0)}ms done=${(synthEnd ?? -1).toFixed(0)}ms bytes=${audioBytes} ${seconds ? seconds.toFixed(2) + "s" : ""} ${decoded}`)
  return run
}

for (let rep = 0; rep < 1 && !ttsBlocked; rep++) {
  for (const s of SENTENCES) {
    if (!(await gatewayUp())) { out.tts_e2e.runs.push({ aborted: "gateway down mid-section" }); console.log("tts: gateway went down mid-section; aborting remaining runs"); break }
    try {
      out.tts_e2e.runs.push(await ttsRun(s, out.tts_e2e.runs.length + 1))
      await new Promise((r) => setTimeout(r, 1500))
    } catch (e) {
      out.tts_e2e.runs.push({ error: String(e) })
      console.log("tts error:", e)
    }
  }
}
const okRuns = out.tts_e2e.runs.filter((r: any) => r.audio_ready_ms)
out.tts_e2e.successful_runs = okRuns.length
out.tts_e2e.synth_done_ms_median = median(okRuns.map((r: any) => r.synth_done_ms))
out.tts_e2e.audio_seconds_median = median(okRuns.map((r: any) => r.audio_seconds))
out.tts_e2e.run1_cold_note = "run 1 includes native TTS model cold-load (ONNX init); later runs are warm"
out.tts_e2e.note = "POST /voice/say -> WS teacher-chunk -> tts-ready -> tts-audio frames (inline base64, native supertonic-3); synth_done = last audio frame"

const resultsDir = join(import.meta.dir, "results")
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, "bench-voice.json"), JSON.stringify(out, null, 2))
console.log("written:", join(resultsDir, "bench-voice.json"))
