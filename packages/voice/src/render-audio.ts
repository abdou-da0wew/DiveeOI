import { Buffer } from "node:buffer"

export type RenderLanguage = "en" | "ar"

export interface RenderAudioRequest {
  text: string
  lang: RenderLanguage
  steps: number
  speed: number
  signal?: AbortSignal
}

export interface RenderAudioResult {
  pcm: Buffer
  sampleRate: number
}

export interface RenderAudioCoordinator {
  render(request: RenderAudioRequest): Promise<RenderAudioResult>
  handle(message: Record<string, unknown>): boolean
  close(reason?: Error): void
  readonly pendingCount: number
}

interface PendingRender {
  chunks: Buffer[]
  bytes: number
  sampleRate: number
  resolve: (result: RenderAudioResult) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
  signal?: AbortSignal
  onAbort?: () => void
}

export interface RenderAudioCoordinatorOptions {
  send(message: Record<string, unknown>): void
  timeoutMs?: number
  maxAudioBytes?: number
  maxTextLength?: number
  maxConcurrent?: number
  firstId?: number
}

export function createRenderAudioCoordinator(options: RenderAudioCoordinatorOptions): RenderAudioCoordinator {
  const timeoutMs = options.timeoutMs ?? 60_000
  const maxAudioBytes = options.maxAudioBytes ?? 16 * 1024 * 1024
  const maxTextLength = options.maxTextLength ?? 4_000
  const maxConcurrent = options.maxConcurrent ?? 2
  let nextId = options.firstId ?? 1_000_000
  const pending = new Map<number, PendingRender>()

  const finish = (id: number, result?: RenderAudioResult, error?: Error) => {
    const job = pending.get(id)
    if (!job) return
    pending.delete(id)
    clearTimeout(job.timer)
    if (job.signal && job.onAbort) job.signal.removeEventListener("abort", job.onAbort)
    if (error) job.reject(error)
    else if (result) job.resolve(result)
    else job.reject(new Error("TTS render finished without audio"))
  }

  return {
    render(request) {
      const text = request.text.trim()
      if (!text) return Promise.reject(new Error("text is required"))
      if (text.length > maxTextLength) {
        return Promise.reject(new Error("text exceeds the audio render limit"))
      }
      if (pending.size >= maxConcurrent) {
        return Promise.reject(new Error("audio render queue is full"))
      }

      if (request.signal?.aborted) return Promise.reject(new Error("TTS render was aborted"))
      const id = nextId++
      return new Promise<RenderAudioResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          try {
            options.send({ type: "cancel", id })
          } catch {
            // The timeout result remains authoritative if the worker is gone.
          }
          finish(id, undefined, new Error("TTS render timed out"))
        }, timeoutMs)

        pending.set(id, {
          chunks: [],
          bytes: 0,
          sampleRate: 44_100,
          resolve,
          reject,
          timer,
          signal: request.signal,
        })
        const job = pending.get(id)!
        if (request.signal) {
          job.onAbort = () => {
            try {
              options.send({ type: "cancel", id })
            } catch {}
            finish(id, undefined, new Error("TTS render was aborted"))
          }
          request.signal.addEventListener("abort", job.onAbort, { once: true })
        }

        try {
          options.send({
            type: "synth",
            id,
            text,
            lang: request.lang,
            steps: request.steps,
            speed: request.speed,
          })
        } catch (error) {
          finish(id, undefined, error instanceof Error ? error : new Error(String(error)))
        }
      })
    },

    handle(message) {
      if (typeof message.id !== "number") return false
      const job = pending.get(message.id)
      if (!job) return false

      if (message.type === "tts-meta") {
        if (typeof message.sample_rate === "number" && Number.isFinite(message.sample_rate)) {
          job.sampleRate = Math.max(8_000, Math.min(192_000, Math.floor(message.sample_rate)))
        }
        return true
      }

      if (message.type === "tts-audio") {
        if (typeof message.b64 !== "string" || message.b64.length > Math.ceil((maxAudioBytes * 4) / 3) + 8) {
          finish(message.id, undefined, new Error("TTS audio chunk is invalid or too large"))
          try {
            options.send({ type: "cancel", id: message.id })
          } catch {}
          return true
        }
        const chunk = Buffer.from(message.b64, "base64")
        if (job.bytes + chunk.length > maxAudioBytes) {
          finish(message.id, undefined, new Error("TTS audio exceeds the response size limit"))
          try {
            options.send({ type: "cancel", id: message.id })
          } catch {}
          return true
        }
        job.bytes += chunk.length
        job.chunks.push(chunk)
        return true
      }

      if (message.type === "tts-done") {
        const pcm = Buffer.concat(job.chunks, job.bytes)
        if (pcm.length === 0) {
          finish(message.id, undefined, new Error("TTS worker returned no audio"))
        } else {
          finish(message.id, { pcm, sampleRate: job.sampleRate })
        }
        return true
      }

      if (message.type === "tts-cancelled") {
        finish(message.id, undefined, new Error("TTS render was cancelled"))
        return true
      }

      return false
    },

    close(reason = new Error("TTS renderer stopped")) {
      for (const id of pending.keys()) finish(id, undefined, reason)
    },

    get pendingCount() {
      return pending.size
    },
  }
}
