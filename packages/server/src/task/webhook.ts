import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import type { LookupFunction } from "node:net"

export interface ResolvedAddress {
  address: string
  family: number
}

export type WebhookLookup = (hostname: string) => Promise<ResolvedAddress[]>
export interface WebhookResponse {
  status: number
  body: string
}

export type WebhookTransport = (
  url: URL,
  body: string,
  pinnedAddress: ResolvedAddress,
  timeoutMs: number,
) => Promise<WebhookResponse>

const ipv4Integer = (address: string): number | undefined => {
  const parts = address.split(".")
  if (parts.length !== 4) return undefined
  const octets = parts.map(Number)
  if (octets.some((part, index) => !/^\d{1,3}$/.test(parts[index]!) || part < 0 || part > 255)) return undefined
  return (((octets[0]! << 24) >>> 0) + (octets[1]! << 16) + (octets[2]! << 8) + octets[3]!) >>> 0
}

const inV4 = (address: string, base: string, bits: number): boolean => {
  const value = ipv4Integer(address)
  const network = ipv4Integer(base)
  if (value === undefined || network === undefined) return false
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  return (value & mask) === (network & mask)
}

const parseV6 = (address: string): number[] | undefined => {
  const normalized = address.toLowerCase().split("%")[0]!
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":")
    const v4 = ipv4Integer(normalized.slice(lastColon + 1))
    if (v4 === undefined) return undefined
    const hi = (v4 >>> 16) & 0xffff
    const lo = v4 & 0xffff
    return parseV6(normalized.slice(0, lastColon) + ":" + hi.toString(16) + ":" + lo.toString(16))
  }
  const halves = normalized.split("::")
  if (halves.length > 2) return undefined
  const left = halves[0] ? halves[0].split(":") : []
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : []
  if (left.concat(right).some((part) => !/^[0-9a-f]{1,4}$/.test(part))) return undefined
  const missing = 8 - left.length - right.length
  if (halves.length === 1 && missing !== 0) return undefined
  if (halves.length === 2 && missing < 1) return undefined
  return [
    ...left.map((part) => parseInt(part, 16)),
    ...Array(Math.max(0, missing)).fill(0),
    ...right.map((part) => parseInt(part, 16)),
  ]
}

export function isPublicWebhookAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) {
    const denied: Array<[string, number]> = [
      ["0.0.0.0", 8],
      ["10.0.0.0", 8],
      ["100.64.0.0", 10],
      ["127.0.0.0", 8],
      ["169.254.0.0", 16],
      ["172.16.0.0", 12],
      ["192.0.0.0", 24],
      ["192.0.2.0", 24],
      ["192.88.99.0", 24],
      ["192.168.0.0", 16],
      ["198.18.0.0", 15],
      ["198.51.100.0", 24],
      ["203.0.113.0", 24],
      ["224.0.0.0", 4],
      ["240.0.0.0", 4],
    ]
    return !denied.some(([base, bits]) => inV4(address, base, bits))
  }
  if (family !== 6) return false
  const words = parseV6(address)
  if (!words) return false
  if (words.every((word) => word === 0)) return false
  if (words.slice(0, 7).every((word) => word === 0) && words[7] === 1) return false
  // IPv4-mapped IPv6 must inherit the IPv4 address policy.
  if (words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff) {
    const v4 = ((words[6]! << 16) | words[7]!) >>> 0
    return isPublicWebhookAddress([
      (v4 >>> 24) & 255,
      (v4 >>> 16) & 255,
      (v4 >>> 8) & 255,
      v4 & 255,
    ].join("."))
  }
  const first = words[0]!
  // Only globally-routed 2000::/3 addresses are accepted. Exclude special-use
  // 2001 ranges, documentation, 6to4 and the well-known NAT64 translation prefix.
  if (first < 0x2000 || first > 0x3fff) return false
  if (first === 0x2002 || (first === 0x2001 && (
    words[1] === 0 || (words[1]! >= 0x10 && words[1]! <= 0x1f) || words[1] === 0x0db8
  ))) return false
  if (first === 0x64 && words[1] === 0xff9b) return false
  return true
}

export async function resolvePublicWebhookTarget(
  value: string,
  resolve: WebhookLookup = async (hostname) => lookup(hostname, { all: true, verbatim: true }),
): Promise<{ url: URL; address: ResolvedAddress }> {
  const url = new URL(value)
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Webhook URL must use HTTP or HTTPS.")
  if (url.username || url.password) throw new Error("Webhook URLs must not contain embedded credentials.")
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "")
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") || hostname.endsWith(".internal") ||
    hostname.endsWith(".test") || hostname.endsWith(".invalid") ||
    hostname.endsWith(".example")) {
    throw new Error("Webhook target resolves to a local or reserved hostname.")
  }
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await resolve(hostname)
  if (addresses.length === 0 || addresses.some((entry) => !isPublicWebhookAddress(entry.address))) {
    throw new Error("Webhook target resolves to a private, reserved, or non-routable address.")
  }
  return { url, address: addresses[0]! }
}

export async function validatePublicWebhookUrl(
  value: string,
  resolve?: WebhookLookup,
): Promise<URL> {
  return (await resolvePublicWebhookTarget(value, resolve)).url
}

/**
 * Perform the request with the already-validated DNS result pinned into the
 * socket lookup callback. This closes the DNS-rebinding gap between validation
 * and the network connection while retaining the original Host header/SNI.
 */
export const requestPinnedWebhook: WebhookTransport = (url, body, pinnedAddress, timeoutMs) =>
  new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? httpsRequest : httpRequest
    const lookupPinned = ((
      _hostname: string,
      options: { all?: boolean },
      callback: (
        error: NodeJS.ErrnoException | null,
        address: string | Array<{ address: string; family: number }>,
        family?: number,
      ) => void,
    ) => {
      if (options?.all) {
        callback(null, [{ address: pinnedAddress.address, family: pinnedAddress.family }])
      } else {
        callback(null, pinnedAddress.address, pinnedAddress.family)
      }
    }) as LookupFunction
    const request = client(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body),
      },
      lookup: lookupPinned,
      servername: url.hostname,
    }, (response) => {
      const status = response.statusCode ?? 0
      if (status >= 300 && status < 400) {
        response.destroy()
        reject(new Error("Webhook redirects are not followed. Configure the final public URL directly."))
        return
      }
      const chunks: Buffer[] = []
      let bytes = 0
      const maxBytes = 8 * 1024
      response.on("data", (value: Buffer | Uint8Array) => {
        const chunk = Buffer.from(value)
        const remaining = maxBytes - bytes
        if (chunk.byteLength > remaining) {
          if (remaining > 0) chunks.push(chunk.subarray(0, remaining))
          bytes = maxBytes
          response.destroy()
          resolve({
            status,
            body: Buffer.concat(chunks).toString("utf8") + " ... (truncated)",
          })
          return
        }
        bytes += chunk.byteLength
        chunks.push(chunk)
      })
      response.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }))
      response.on("error", reject)
    })
    request.setTimeout(timeoutMs, () => request.destroy(new Error("Webhook request timed out.")))
    request.on("error", reject)
    request.end(body)
  })

export async function sendTaskWebhook(
  value: string,
  payload: unknown,
  options: {
    lookup?: WebhookLookup
    transport?: WebhookTransport
    timeoutMs?: number
  } = {},
): Promise<string> {
  const target = await resolvePublicWebhookTarget(value, options.lookup)
  const response = await (options.transport ?? requestPinnedWebhook)(
    target.url,
    JSON.stringify(payload),
    target.address,
    Math.min(15_000, Math.max(1_000, options.timeoutMs ?? 8_000)),
  )
  return "HTTP " + response.status + " " + response.body.slice(0, 500)
}
