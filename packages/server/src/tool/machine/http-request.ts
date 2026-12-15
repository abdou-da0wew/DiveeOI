import { Effect, Schema } from "effect"
import * as Tool from "../tool"
import DESCRIPTION from "./http-request.txt"
import {
  clampHttpRequestTimeout,
  readResponseBodyLimited,
  responseHeadersForTool,
  validateHttpRequestInput,
} from "./http-request-policy"

export const Parameters = Schema.Struct({
  url: Schema.String.annotate({ description: "The URL to request (must be http or https)" }),
  method: Schema.optional(Schema.Literals(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] as const)).annotate({
    description: "HTTP method (default GET)",
  }),
  headers: Schema.optional(Schema.Record(Schema.String, Schema.String)).annotate({
    description: "Request headers as a flat object",
  }),
  body: Schema.optional(Schema.String).annotate({
    description: "Request body (string). Only meaningful for POST/PUT/PATCH.",
  }),
  timeoutMs: Schema.optional(Schema.Number).annotate({
    description: "Request timeout in milliseconds (default 15000)",
  }),
})

const DEFAULT_ALLOWED_HOSTS = [
  "localhost",
  "127.0.0.1",
  "::1",
  /^10\./,
  /^172\.(1[6-9]|2[0-9]|3[01])\./,
  /^192\.168\./,
  /^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./,
]

function isAllowlisted(host: string): boolean {
  return DEFAULT_ALLOWED_HOSTS.some((pat) =>
    typeof pat === "string" ? pat === host : pat.test(host),
  )
}

interface HttpRequestMetadata {
  url: string
  method: string
  status?: number
  allowlisted: boolean
  available: boolean
  reason: string
  error?: string
}

export const HttpRequestTool = Tool.define(
  "http_request",
  Effect.gen(function* () {
    return {
      description: DESCRIPTION,
      parameters: Parameters,
      execute: (
        params: {
          url: string
          method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD"
          headers?: Record<string, string>
          body?: string
          timeoutMs?: number
        },
        ctx: Tool.Context,
      ) =>
        Effect.gen(function* () {
          const method = params.method ?? "GET"
          let parsedUrl: URL
          try {
            parsedUrl = new URL(params.url)
          } catch (err) {
            const meta: HttpRequestMetadata = {
              url: params.url,
              method,
              allowlisted: false,
              available: false,
              reason: "invalid-url",
              error: (err as Error).message,
            }
            return {
              output: `Invalid URL: ${(err as Error).message}`,
              title: "http_request (invalid URL)",
              metadata: meta,
            }
          }
          if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
            const meta: HttpRequestMetadata = {
              url: params.url,
              method,
              allowlisted: false,
              available: false,
              reason: "bad-protocol",
              error: `Unsupported protocol: ${parsedUrl.protocol}`,
            }
            return {
              output: `Unsupported protocol: ${parsedUrl.protocol}`,
              title: "http_request (bad protocol)",
              metadata: meta,
            }
          }
          const inputProblem = validateHttpRequestInput(params)
          if (inputProblem) {
            return {
              output: inputProblem,
              title: "http_request (input rejected)",
              metadata: {
                url: params.url,
                method,
                allowlisted: isAllowlisted(parsedUrl.hostname),
                available: false,
                reason: "input-limit",
                error: inputProblem,
              } satisfies HttpRequestMetadata,
            }
          }
          const allowlisted = isAllowlisted(parsedUrl.hostname)
          if (!allowlisted) {
            yield* ctx.ask({
              permission: "http_request",
              patterns: [parsedUrl.host],
              always: [],
              metadata: { url: params.url, method, host: parsedUrl.host },
            })
          }
          const timeoutMs = clampHttpRequestTimeout(params.timeoutMs)
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), timeoutMs)
          try {
            // Never follow redirects automatically: each new host would need a
            // fresh permission check, and credentials must not cross origins.
            const fetched = yield* Effect.tryPromise(() =>
              fetch(params.url, {
                method,
                headers: params.headers ?? {},
                body: params.body,
                redirect: "manual",
                signal: controller.signal,
              }),
            ).pipe(
              Effect.map((response) => ({ ok: true as const, response })),
              Effect.catch((err) => Effect.succeed({ ok: false as const, err: err as Error })),
            )
            if (!fetched.ok) {
              const meta: HttpRequestMetadata = {
                url: params.url,
                method,
                allowlisted,
                available: true,
                reason: fetched.err.name,
                error: fetched.err.message,
              }
              return {
                output: "Request failed: " + fetched.err.message,
                title: "http_request (failed: " + fetched.err.name + ")",
                metadata: meta,
              }
            }
            const response = fetched.response
            if (response.status >= 300 && response.status < 400) {
              yield* Effect.promise(async () => {
                await response.body?.cancel().catch(() => undefined)
              })
              const meta: HttpRequestMetadata = {
                url: params.url,
                method,
                status: response.status,
                allowlisted,
                available: true,
                reason: "redirect-blocked",
              }
              return {
                output: "Redirect blocked (HTTP " + response.status + "). Request the redirect destination separately so permissions can be checked for that host.",
                title: "http_request (redirect blocked: " + response.status + ")",
                metadata: meta,
              }
            }
            const body = yield* Effect.tryPromise(() => readResponseBodyLimited(response)).pipe(
              Effect.catch((err) =>
                Effect.succeed({
                  text: "(body read failed: " + (err as Error).message + ")",
                  truncated: true,
                  bytes: 0,
                }),
              ),
            )
            const meta: HttpRequestMetadata = {
              url: params.url,
              method,
              status: response.status,
              allowlisted,
              available: true,
              reason: "",
            }
            return {
              output: JSON.stringify(
                {
                  status: response.status,
                  statusText: response.statusText,
                  headers: responseHeadersForTool(response),
                  body: body.text,
                  truncated: body.truncated,
                  bodyBytes: body.bytes,
                },
                null,
                2,
              ),
              title: method + " " + parsedUrl.host + " -> " + response.status,
              metadata: meta,
            }
          } finally {
            clearTimeout(timer)
          }
        }),
    }
  }),
)
