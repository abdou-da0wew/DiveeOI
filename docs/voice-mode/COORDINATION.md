# Voice Mode Parallel Work Coordination

**Date:** 2026-12-09  
**Shared branch:** `task/voice-browser-e2e`  
**Shared board thread:** `msg_c0ce518a-88d3-4468-ad46-523cce97f8ae_1` in the Vercel `General/general` board.

## Work ownership

- **Priority 1, parallel ChatGPT:** main server ownership of voice gateway startup, recovery, shutdown, and secure configuration. This owner must confirm its actual file ownership and API contract in the shared board thread.
- **Priority 2, current ChatGPT:** LLM response lifecycle integration: associate assistant text with real session/message/part IDs, model each assistant response as a cancellable voice turn, flush only on successful completion, and suppress output after abort/error/disable.

## Collision guard

The shared worktree already contains a large set of uncommitted changes. The voice gateway bridge and runtime have overlapping edits, and some current on-disk changes cannot safely be attributed to one agent from `git status` alone.

The agents have confirmed ownership in the shared board thread.

**Priority 1 owner:**
- `packages/server/src/voice/gateway-manager.ts` and tests.
- `packages/server/src/voice/gateway-config.ts` and tests.
- `packages/server/src/voice/gateway-runtime.ts` and tests.
- `packages/server/src/main.ts` signal handling and teardown.
- `packages/server/src/server/routes/instance/httpapi/handlers/voice.ts` proxy configuration.
- In `packages/server/src/voice/bridge.ts`: gateway config, child spawning/manager integration, authenticated transport helpers, and shutdown wiring only.

**Priority 2 owner (current ChatGPT):**
- `packages/server/src/voice/session-events.ts` and tests.
- In `packages/server/src/voice/bridge.ts`: assistant turn/event adapter, per-turn speech queue, and turn-aware /voice/say + /voice/interrupt requests only.
- `packages/server/src/voice/bridge.test.ts`: event/turn lifecycle integration tests.
- `packages/voice/src/server.ts`: gateway-side turn queue, synthesis ordering, native TTS cancellation, and authenticated interrupt route.
- `packages/app/src/components/prompt-input/voice.ts` and `prompt-input.tsx`: browser playback cancellation and explicit user barge-in/session abort.

Do not edit the Priority 1-owned manager/config/runtime or server teardown sections. If the shared bridge transport contract must change, post the proposed interface/diff in the board thread before editing. Do not reset, checkout, or revert broad areas of this shared worktree. Preserve all existing user/agent changes.

## Current Priority 2 work

Isolated files authored for the LLM event lifecycle:

- `packages/server/src/voice/session-events.ts`
- `packages/server/src/voice/session-events.test.ts`

The event handler consumes the real event envelope shapes:

- `message.updated` identifies whether a message belongs to the user or assistant and carries any final assistant error.
- `message.part.updated` establishes part type and parent message association.
- `message.part.delta` adds assistant text by session/message/part ID.
- `session.status` busy starts or resumes a fresh LLM attempt; idle flushes only a normal final tail. Retry status leaves the current turn attached until the processor starts the next attempt.
- `session.error` and assistant message errors cancel the active turn and latch the session terminal until the next busy event.
- `message.part.removed` and `message.removed` clear part/message state.

It must never speak user prompt text, reasoning, tools, ignored/synthetic parts, or late deltas from a failed/aborted turn. Each turn carries a unique ID and monotonically increasing chunk index. A new turn supersedes any prior audio still playing.

## Agreed and implemented integration contract

The event adapter emits speech chunks with:

```ts
{
  sessionID: string
  turnID: string
  chunk: number
  text: string
}
```

and turn invalidation with:

```ts
{
  sessionID: string
  turnID: string
  reason: "aborted" | "failed" | "superseded" | "disabled"
}
```

The identity now propagates end-to-end through the main-server bridge, authenticated gateway routes, native TTS job metadata, and browser playback queue. The gateway rejects already-cancelled turns, removes active native job IDs for the exact session/turn pair, forwards cancellation to the Rust sidecar, and sends a turn-tagged interruption so the browser discards stale PCM. The agreed internal requests are:

- `POST /voice/say` with `{ text, lang, sessionId, turnId, chunk }`
- `POST /voice/interrupt` with `{ sessionId, turnId, reason }`
- `POST /voice/complete` with `{ sessionId, turnId }`, queued after that turn's speak requests.

All three requests use `x-voice-bridge`; that token never reaches the browser. Completion is signalled only after the main server observes normal LLM idle and the gateway has drained every native TTS job for the turn. Silent/code-only turns complete immediately; cancelled turns never emit a later completion.

Explicit user barge-in now stops browser playback, cancels gateway speech, and invokes the existing authenticated DiveeOI `session.abort` operation. Passive microphone capture/draft display still does not silently submit or abort an LLM turn.

**Native cancellation boundary:** the gateway immediately removes the cancelled job from its active set, so late PCM frames are dropped and cannot reach the browser. The Rust sidecar also receives `tts.cancel`, but ONNX inference itself may continue until the current synchronous inference call returns; this change guarantees output suppression, not guaranteed mid-inference compute preemption.

## Validation snapshot

- Server voice suite: `bun test --timeout 120000 src/voice/gateway-config.test.ts src/voice/gateway-manager.test.ts src/voice/gateway-runtime.test.ts src/voice/session-events.test.ts src/voice/bridge.test.ts` passed **24 tests, 105 assertions**.
- The LLM event adapter suite passes **6 tests / 21 assertions**, including normal-completion callback, duplicate-idle suppression, abort/error suppression, retry recovery, and late-delta rejection.
- Bridge integration passes **1 test / 24 assertions**, covering real GlobalBus event envelopes, assistant-only filtering, chunk ordering, one-time tickets, authenticated speak/interrupt/complete calls, and cancellation.
- Process-level gateway route smoke: a real Bun gateway process accepted an authenticated session WebSocket; unauthenticated `/voice/complete` returned 401, the first authenticated completion returned 200 and emitted one turn-tagged browser event, a duplicate was idempotent, and a cancelled turn's late completion returned 409.
- App voice interruption/playback guard passes **8 tests / 35 assertions** across two files: two-frame onset, one-shot interruption, non-speaking input, silence reset, turn-scoped PCM admission, local cancellation acknowledgement, stale-turn rejection, and legacy untagged events.
- Voice package: `bun test` passes **50 tests / 153 assertions across 7 files**, covering speech Markdown, pronunciation controls, turn cancellation/completion tracking, PCM render limits, access control, runtime paths, autocorrect, and chunking.
- Voice package typecheck: passed.
- App package typecheck: passed on 2026-12-10 after aligning prompt, PTY create/update, and global config callers with the generated SDK request-body wrappers (objects109, objects106, objects107, and config1).
- Server package typecheck: passed on 2026-12-10 after aligning ACP prompt and HTTP SDK test calls with the generated request-body wrappers. Generated SDK files were not modified.

## Handoff protocol

1. Ownership and the HTTP contract were confirmed in the shared Vercel board thread (replies `_3` and `_4`).
2. Priority 1 owns manager/config/runtime, main server teardown, route proxy config, and only the gateway supervision/config sections of `bridge.ts`.
3. Priority 2 owns the session event adapter/types/tests, turn/event sections of `bridge.ts`, turn-aware gateway synthesis/cancellation, and app playback/barge-in.
4. Any change to the shared HTTP contract must be posted in the board thread before editing.
5. The additive authenticated `POST /voice/complete` contract is implemented on Priority 2-owned files. The gateway completes only after the normal LLM idle callback and final native job drain. Priority 1 retains all manager/config/runtime and main teardown ownership.
6. Explicit mic-button barge-in and automatic two-frame speech-onset barge-in both stop playback and invoke the existing authenticated `session.abort`. Automatic interruption is covered by `packages/app/src/components/prompt-input/voice-barge-in.test.ts`.
7. Current targeted validation: session event adapter 6 tests / 21 assertions; bridge integration 1 / 24; app voice interruption/playback guard 8 / 35; voice turn cancellation/completion 8 / 25; speech rendering 5 / 23. Voice package typecheck and app/server typechecks pass.
8. Both agents append validation and final touched-file lists here and in the board thread before finishing.

## 2026-12-10 follow-up

- Confirmed packages/server/test/voice-live-smoke.tmp.ts is absent after the laptop restart; no lingering Divee voice gateway or live-smoke process was found.
- App and server typechecks both pass after adapting stale callers to the currently generated SDK body shapes. No generated SDK files were edited.
- Regression suites pass: voice package 50 tests / 153 assertions; server voice suite 24 / 105; app voice barge-in/playback 8 / 35.
- packages/server/test/server/httpapi-sdk.test.ts remains runtime-blocked in this worktree: all 17 tests fail during fixture startup, before route assertions, because the currently uncommitted InstanceState.context change throws when InstanceRef is absent. This is outside the voice ownership split and was not changed here. The test file itself now typechecks.
