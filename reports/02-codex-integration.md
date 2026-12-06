# Codex Integration

## Role and architecture

Codex is DiveeOI's OpenAI provider/authentication integration for Codex-capable models, not a separate autonomous agent runtime. DiveeOI's agent loop, tool invocation, permissions, and session lifecycle remain in `packages/server/src/session/prompt.ts` and supporting modules. The Codex layer adapts authentication and transport for Responses API-compatible models.

Inspected files: `packages/server/src/plugin/openai/codex.ts`, `ws-pool.ts`, `ws.ts`, `packages/server/src/session/prompt/codex.txt`, `packages/server/src/provider/transform.ts`, and `packages/server/test/plugin/codex.test.ts`.

## Implemented capabilities

The integration includes browser OAuth with PKCE, device-code/headless authorization, access-token refresh, concurrent refresh deduplication, ChatGPT account ID extraction, and model filtering. It adapts requests to the Responses API, maps Codex reasoning effort, and selects a Codex-oriented prompt for Codex model identifiers.

Transport supports Responses WebSocket, session-affine connection pooling, rotation and idle cleanup, retry/cancellation, and HTTP fallback when WebSocket is unavailable, busy, or fails. This is a sensible design because the persistent transport is an optimization rather than a hard availability dependency.

## Findings

COD-01: Fixed OAuth callback port on 1455 can collide with another process and prevents clean concurrent flows. Prefer ephemeral loopback binding, or serialize fixed-port attempts.

COD-02: Pending OAuth state is shared at module scope. Two concurrent logins can overwrite or invalidate one another. Store independent flows in a map keyed by random state, with a per-flow verifier, listener, timeout, and one-time consumption.

COD-03: Listener cleanup is asymmetric. Success closes the callback listener, but timeout/error cleanup is not consistently guaranteed. Use idempotent finally cleanup for listener, timers, and pending state.

COD-04: Callback listener does not explicitly bind to loopback. Bind to 127.0.0.1 (and IPv6 loopback if needed), validate host/path/state, and reject unexpected requests. Actual exposure depends on runtime defaults.

COD-05: The configurable `issuer` is used for token refresh, while authorization and device-code flows still use hardcoded endpoints. A custom issuer can therefore partially work. Normalize issuer configuration and derive every OAuth endpoint from it.

COD-06: Unit tests cover token parsing/refresh and WebSocket behavior, but no live callback lifecycle test was found. Add fake-provider tests for success, denial, invalid state, timeout, port collision, and concurrent flows.

## Test evidence

- `test/plugin/codex.test.ts`: 16/16 passed in an isolated run.
- `test/plugin/openai-ws.test.ts`: 30/30 passed in an isolated run.
- A combined invocation encountered an unnamed lifecycle-hook timeout after tests, so suites were run separately.

These results validate covered unit paths, not concurrent browser OAuth or a real provider authorization cycle.

## Acceptance criteria

Concurrent flows remain independent; callback listeners bind only to loopback and close on every terminal path; abandoned flows expire; every OAuth stage honors the configured issuer; fake-provider tests cover success and failure paths; existing WebSocket affinity, fallback, cancellation, and cleanup tests remain green.
