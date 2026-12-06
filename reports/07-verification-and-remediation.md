# Verification, Confidence, and Remediation Plan

## 1. Investigation baseline

- Repository: `/home/ababado/DiveeOI-ai-learning-update`
- Branch: `feature/tl-coenx-binary`
- HEAD observed: `0864839`
- No tracked modifications were observed before report generation.
- Pre-existing untracked file: `packages/app/s18-ui-probe.ts`.

The results reflect the working tree at investigation time. Re-check source and branch before implementing fixes because later commits may have changed relevant paths.

## 2. Verification results

| Area | Verification | Result | What it establishes |
|---|---|---|---|
| Codex | `test/plugin/codex.test.ts` isolated | 16/16 passed | Covered Codex unit cases pass |
| Codex WS | `test/plugin/openai-ws.test.ts` isolated | 30/30 passed | Covered transport cases pass |
| Codex OAuth | Live browser OAuth | Not verified | Concurrent flow and callback lifecycle unproven |
| Voice | `packages/voice` Bun tests | 18 passed, 0 failed; 40 expects | Covered package unit cases pass |
| Voice | Dec 1 E2E | `VoiceGatewayUnavailable`; WS did not complete | UI path reached connecting state; full voice pipeline unverified |
| Voice Rust | Cargo tests | Not verified | Prior attempt timed out |
| TL | Full package Bun tests | Passed, exit 0, ~73 sec | Recorded package suite passed |
| TL | `bun run typecheck` | Passed | Learning package typecheck passed |
| TL native | Rust tests | 17 passed | Covered retrieval tests pass |
| TL native | Smoke verification | `NATIVE-RETRIEVAL-OK` | Native retrieval smoke passed |
| TL native | fmt / Clippy | Failed | Formatting and lint issues remain |
| Coenx | TypeScript package typecheck | Passed | Package typecheck passed |
| Coenx | Rust tests | 16/16 passed | Covered Rust tests passed |
| Coenx | Full Bun tests | Failed | Missing `fontTools`; native MP4 timeout/cascade |
| Coenx | fmt / Clippy | Failed | Formatting and `too_many_arguments` findings remain |
| Core | Full server typecheck | Not rerun | No conclusion about current server typecheck |
| Core | Full packaged E2E | Not rerun | No global release-readiness conclusion |

## 3. Confidence definitions

- **Confirmed source behavior:** Inspected implementation directly demonstrates the behavior or mismatch.
- **Observed runtime/test behavior:** A recorded test or QA run demonstrated the result.
- **Conditional risk:** Weakness is present in source, but exploitability depends on deployment topology, reachability, or surrounding middleware.
- **Not verified:** The path was not tested sufficiently; absence of evidence is not evidence of correctness.

## 4. Prioritized remediation

### P0: Voice isolation and authorization

**Deliverables:** Per-connection voice context; unicast transcript/state/audio; explicit room membership only if required; loopback-only gateway or mandatory gateway auth; user/instance/session/audience-bound expiring tickets; mandatory `/voice/say` authorization.

**Exit criteria:** Two-client isolation tests pass for transcript, state, and audio. Unauthenticated direct gateway access fails. Cross-session and replayed tickets fail.

### P0: TL book authorization

**Deliverables:** Shared server-side authorization helper and enforcement in search, section read, outline, find-term, notes, and every future book-ID accepting tool. Tests cover cross-session and mixed ID lists.

**Exit criteria:** No tool can access a book not attached to the authenticated session.

### P1: TL retrieval consistency and student runtime

**Deliverables:** One retrieval service shared by normal turns and book tools; canonical thresholds; correct student artifact discovery/install contract; startup diagnostics identifying the active encoder and fallback reason; consistent Rust/TypeScript artifact validation.

**Exit criteria:** Same query/configuration uses the same encoder and thresholds across entry points. A clean runtime test proves the promoted student artifact is loaded.

### P1: Voice packaged startup and settings

**Deliverables:** Packaged gateway runtime resolver; typed propagation for autocorrect, speed, voice, language, and engine; explicit Python worker packaging/degraded-mode policy; health/readiness reporting.

**Exit criteria:** Packaged application starts the gateway without relying on `process.execPath` containing `bun`. UI settings match effective runtime configuration. Full microphone-to-audio E2E passes.

### P1: Coenx output and tool contract

**Deliverables:** Shared audio/video artifact storage resolver; lesson tool wired to structured builder or accurately renamed; prompt capability descriptions synchronized with registry; deterministic renderer fixtures and dependency preflight.

**Exit criteria:** Packaged output is retrievable from session UI. Every advertised tool exists. Native tests clean up processes and pass in a documented environment.

### P2: Codex OAuth lifecycle

**Deliverables:** Per-flow pending-state map; explicit loopback callback binding; unified `finally` cleanup; consistent issuer handling; fake-provider integration tests for concurrent and failed flows.

**Exit criteria:** Concurrent flows remain independent. Every terminal path releases listener/state. All OAuth endpoints honor configured issuer.

### P2: Core integration contracts

**Deliverables:** Native runtime manifest/staging verification; runtime registry as source of truth for prompt capabilities; packaged smoke test; resource authorization checklist for tools accepting IDs or paths.

**Exit criteria:** Release pipeline verifies sidecars/assets; prompt references cannot drift from registered tools; cross-session authorization tests cover each resource-bearing tool family.

## 5. Regression test matrix

| Test family | Minimum cases |
|---|---|
| Voice isolation | Two sessions; transcript, TTS, and mode isolation; disconnect cleanup |
| Voice auth | Missing/invalid token; expired/replayed ticket; wrong session; direct gateway access |
| Voice packaging | Dev and compiled runtime; missing sidecar/model; worker crash/restart |
| TL authorization | Unauthorized ID for each tool; mixed IDs; detached/deleted book |
| TL retrieval | Teacher/student selection; native/fallback; same thresholds across paths |
| TL grounding | Unsupported claim; mismatched citation; missing chunk; numeric mismatch; short answer; verifier exception |
| Coenx artifacts | Audio/video in dev and packaged mode; retrieval; invalid path rejection |
| Coenx registry | Every prompt tool exists; every registered tool has accurate schema/handler |
| Coenx renderer | Fonts, images, audio, transitions, 3D, short MP4, timeout cleanup |
| Codex OAuth | Success, denial, state mismatch, timeout, collision, concurrent flow, custom issuer |
| Core packaging | Sidecar presence, executable permissions, model assets, data directory, writable render path |

## 6. Operational cautions

- The development machine is resource-constrained. Do not run all native render, full server, and model tests concurrently.
- Run fast package tests first, then targeted integration tests, then native render/E2E tests serially.
- Record exact commit, environment, model directory, runtime executable, and relevant environment variables for each run.
- A UI setting is not implemented until its value is observed at the worker/runtime boundary.
- A tool allowlist is not resource authorization.
- A completed render is not proof that the session UI can access the artifact.

## 7. Final assessment

The highest-priority fixes are clear: Voice must become connection-isolated and independently protected at its gateway boundary; TL must authorize every book resource against the current session. The next reliability gains come from making runtime configuration, model selection, native packaging, artifact storage, and tool registration contracts explicit and testable. The existing architecture provides a workable foundation, but these boundaries need to be treated as release-critical rather than incidental integration details.
