import { describe, expect, it } from "bun:test"
import { createRenderAudioCoordinator } from "./render-audio"

describe("bounded Voice audio rendering", () => {
  it("routes each synthesis result by its job id and returns PCM metadata", async () => {
    const sent: Record<string, unknown>[] = []
    const renderer = createRenderAudioCoordinator({
      send: (message) => sent.push(message),
      firstId: 1234,
    })

    const resultPromise = renderer.render({
      text: "A short narration",
      lang: "en",
      steps: 5,
      speed: 1.05,
    })
    const job = sent[0]!
    expect(job).toMatchObject({ type: "synth", id: 1234, lang: "en" })

    expect(renderer.handle({ type: "tts-meta", id: 1234, sample_rate: 24_000 })).toBe(true)
    expect(renderer.handle({ type: "tts-audio", id: 1234, b64: Buffer.from([1, 2, 3, 4]).toString("base64") })).toBe(
      true,
    )
    expect(renderer.handle({ type: "tts-done", id: 1234 })).toBe(true)

    const result = await resultPromise
    expect(result.sampleRate).toBe(24_000)
    expect([...result.pcm]).toEqual([1, 2, 3, 4])
    expect(renderer.pendingCount).toBe(0)
  })

  it("rejects text that exceeds its configured bound before contacting the worker", async () => {
    const sent: Record<string, unknown>[] = []
    const renderer = createRenderAudioCoordinator({
      send: (message) => sent.push(message),
      maxTextLength: 5,
    })

    await expect(renderer.render({ text: "too long", lang: "en", steps: 5, speed: 1 })).rejects.toThrow("text exceeds")
    expect(sent).toHaveLength(0)
  })

  it("rejects concurrent jobs beyond the configured queue size", async () => {
    const sent: Record<string, unknown>[] = []
    const renderer = createRenderAudioCoordinator({
      send: (message) => sent.push(message),
      maxConcurrent: 1,
      timeoutMs: 2_000,
    })

    const first = renderer.render({ text: "first", lang: "en", steps: 5, speed: 1 })
    await expect(renderer.render({ text: "second", lang: "en", steps: 5, speed: 1 })).rejects.toThrow("queue is full")
    renderer.close()
    await expect(first).rejects.toThrow("stopped")
  })

  it("cancels and rejects when the worker exceeds the synthesis deadline", async () => {
    const sent: Record<string, unknown>[] = []
    const renderer = createRenderAudioCoordinator({
      send: (message) => sent.push(message),
      timeoutMs: 5,
    })

    const request = renderer.render({ text: "slow", lang: "en", steps: 5, speed: 1 })
    await expect(request).rejects.toThrow("timed out")
    expect(sent[0]).toMatchObject({ type: "synth" })
    expect(sent[1]).toMatchObject({ type: "cancel", id: sent[0]!.id })
    expect(renderer.pendingCount).toBe(0)
  })

  it("cancels an in-flight render when the caller aborts", async () => {
    const sent: Record<string, unknown>[] = []
    const renderer = createRenderAudioCoordinator({
      send: (message) => sent.push(message),
      timeoutMs: 2_000,
    })
    const controller = new AbortController()
    const request = renderer.render({
      text: "abort this narration",
      lang: "en",
      steps: 5,
      speed: 1,
      signal: controller.signal,
    })
    const id = sent[0]!.id as number
    controller.abort()
    await expect(request).rejects.toThrow("aborted")
    expect(sent[1]).toEqual({ type: "cancel", id })
    expect(renderer.pendingCount).toBe(0)
  })

  it("cancels an over-sized response and frees the pending slot", async () => {
    const sent: Record<string, unknown>[] = []
    const renderer = createRenderAudioCoordinator({
      send: (message) => sent.push(message),
      maxAudioBytes: 3,
    })

    const request = renderer.render({ text: "bounded", lang: "en", steps: 5, speed: 1 })
    const id = sent[0]!.id as number
    expect(renderer.handle({ type: "tts-audio", id, b64: Buffer.from([1, 2, 3, 4]).toString("base64") })).toBe(true)
    await expect(request).rejects.toThrow("size limit")
    expect(sent[1]).toMatchObject({ type: "cancel", id })
    expect(renderer.pendingCount).toBe(0)
  })
})
