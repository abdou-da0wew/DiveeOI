import { describe, expect, test } from "bun:test"
import {
  HTTP_REQUEST_BODY_LIMIT_BYTES,
  HTTP_RESPONSE_LIMIT_BYTES,
  clampHttpRequestTimeout,
  readResponseBodyLimited,
  responseHeadersForTool,
  validateHttpRequestInput,
} from "./http-request-policy"

describe("http_request resource limits", () => {
  test("clamps request timeout to finite bounded values", () => {
    expect(clampHttpRequestTimeout(undefined)).toBe(15_000)
    expect(clampHttpRequestTimeout(Number.NaN)).toBe(15_000)
    expect(clampHttpRequestTimeout(-1)).toBe(1_000)
    expect(clampHttpRequestTimeout(999_999)).toBe(60_000)
    expect(clampHttpRequestTimeout(12_345)).toBe(12_345)
  })

  test("rejects oversized request bodies and headers before network access", () => {
    expect(validateHttpRequestInput({ body: "x".repeat(HTTP_REQUEST_BODY_LIMIT_BYTES + 1) })).toContain("exceeds")
    expect(validateHttpRequestInput({ headers: Object.fromEntries(Array.from({ length: 65 }, (_, i) => ["x-" + i, "v"])) })).toContain("too many headers")
    expect(validateHttpRequestInput({ headers: { "x-large": "v".repeat(8 * 1024 + 1) } })).toContain("length")
    expect(validateHttpRequestInput({ body: "small", headers: { accept: "text/plain" } })).toBeUndefined()
  })

  test("reads small streaming responses without truncation", async () => {
    const response = new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("one"))
        controller.enqueue(new TextEncoder().encode(" two"))
        controller.close()
      },
    }))
    await expect(readResponseBodyLimited(response, 32)).resolves.toEqual({
      text: "one two",
      truncated: false,
      bytes: 7,
    })
  })

  test("stops reading as soon as the byte limit is reached", async () => {
    let cancelled = false
    let pulls = 0
    const response = new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1
        if (pulls > 1) return
        controller.enqueue(new Uint8Array(32).fill(65))
        controller.enqueue(new Uint8Array(32).fill(66))
      },
      cancel() {
        cancelled = true
      },
    }))
    const result = await readResponseBodyLimited(response, 40)
    expect(result.truncated).toBe(true)
    expect(result.bytes).toBe(40)
    expect(new TextEncoder().encode(result.text.split("\n...")[0]!).length).toBe(40)
    expect(cancelled).toBe(true)
  })

  test("uses content-length to reject a known oversized body without reading it", async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    })
    const response = new Response(stream, { headers: { "content-length": String(HTTP_RESPONSE_LIMIT_BYTES + 1) } })
    const result = await readResponseBodyLimited(response)
    expect(result.truncated).toBe(true)
    expect(result.text).toContain("exceeds")
    expect(cancelled).toBe(true)
  })

  test("limits headers exposed to the model", () => {
    const headers = new Headers()
    for (let i = 0; i < 70; i++) headers.set("x-header-" + i, "a".repeat(3000))
    const output = responseHeadersForTool(new Response(null, { headers }))
    expect(Object.keys(output).length).toBeLessThanOrEqual(64)
    expect(Math.max(...Object.values(output).map((value) => value.length))).toBeLessThanOrEqual(2048)
  })
})
