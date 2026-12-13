export const HTTP_RESPONSE_LIMIT_BYTES = 64 * 1024
export const HTTP_REQUEST_BODY_LIMIT_BYTES = 1024 * 1024
export const HTTP_REQUEST_TIMEOUT_MIN_MS = 1_000
export const HTTP_REQUEST_TIMEOUT_MAX_MS = 60_000

export function clampHttpRequestTimeout(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 15_000
  return Math.max(HTTP_REQUEST_TIMEOUT_MIN_MS, Math.min(HTTP_REQUEST_TIMEOUT_MAX_MS, Math.floor(value)))
}

export function validateHttpRequestInput(input: {
  body?: string
  headers?: Record<string, string>
}): string | undefined {
  if (input.body !== undefined && new TextEncoder().encode(input.body).byteLength > HTTP_REQUEST_BODY_LIMIT_BYTES) {
    return "Request body exceeds the " + HTTP_REQUEST_BODY_LIMIT_BYTES + "-byte limit."
  }
  const headers = Object.entries(input.headers ?? {})
  if (headers.length > 64) return "Request contains too many headers (maximum 64)."
  for (const [name, value] of headers) {
    if (!name || name.length > 256 || value.length > 8 * 1024) {
      return "A request header exceeds the allowed name or value length."
    }
  }
  return undefined
}

export interface LimitedBody {
  text: string
  truncated: boolean
  bytes: number
}

/** Stream a response body with a strict byte budget; never buffer the full body. */
export async function readResponseBodyLimited(
  response: Response,
  maxBytes = HTTP_RESPONSE_LIMIT_BYTES,
): Promise<LimitedBody> {
  const contentLength = Number(response.headers.get("content-length") ?? 0)
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    return {
      text: "(response body exceeds the " + maxBytes + "-byte limit)",
      truncated: true,
      bytes: 0,
    }
  }
  if (!response.body) return { text: "", truncated: false, bytes: 0 }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const parts: string[] = []
  let bytes = 0
  let truncated = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const remaining = maxBytes - bytes
      if (value.byteLength > remaining) {
        if (remaining > 0) parts.push(decoder.decode(value.subarray(0, remaining), { stream: true }))
        bytes += Math.max(0, remaining)
        truncated = true
        await reader.cancel("HTTP response body limit reached").catch(() => undefined)
        break
      }
      bytes += value.byteLength
      parts.push(decoder.decode(value, { stream: true }))
    }
    if (!truncated) parts.push(decoder.decode())
  } finally {
    reader.releaseLock()
  }
  return {
    text: parts.join("") + (truncated ? "\n... (truncated at response byte limit)" : ""),
    truncated,
    bytes,
  }
}

export function responseHeadersForTool(response: Response): Record<string, string> {
  const entries = [...response.headers.entries()].slice(0, 64)
  return Object.fromEntries(entries.map(([name, value]) => [name, value.slice(0, 2048)]))
}
