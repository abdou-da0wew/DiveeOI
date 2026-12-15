# DiveeOI feature status and verification — 2026-12-07

**Source branch:** task/voice-browser-e2e  
**Source checkpoint:** working tree based on 039b03c (the same base as current dev).  
**Evidence rule:** only results actually run in this checkout are marked verified. Historical measurements and unverified end-to-end work remain separate.

## Verification summary

| Area | Current result | Qualification |
|---|---:|---|
| Root monorepo typecheck | 16/16 Turbo tasks passed | Run before the final SDK codegen; the subsequent standalone SDK build/tsc passed. Turbo 2.9.14 printed a non-fatal Bun lockfile parser warning |
| DB tests | 1,143 passed | Full package suite |
| Learning tests | 334 passed, 1 skipped | Skip is the scanned-PDF OCR-on integration case |
| Memory tests | 14 passed | Full memory package suite; test-generated tracked memory files were restored afterward |
| Coenx tests | 169 passed | Includes 8 native MP4 renderer tests |
| UI tests | 83 passed | Full UI package suite |
| Voice tests | 37 passed | Full Voice package suite |
| Dependency audit | 0 advisories | Bun 1.4.5, after frozen/offline install |
| Packaged Voice gateway | Compiled and launched | Standalone health check passed; unauthenticated render endpoint returned 401 |
| SDK package build | Passed | OpenAPI generation, current SSE patch, generated type alias and SDK TypeScript build passed |
| DNS-pinned webhook transport | Local socket test passed | Pinned IP, Host header, payload and response verified |
| Browser mic → LLM → speaker | Not verified | Vite/server children entered uninterruptible disk wait before opening ports |
| Colab training/benchmarks | Blocked by account capacity | CLI balance 0.00 compute units; no active sessions |

## Targeted Learning

The standalone book_search tool now uses the same configured query-encoder and native/TypeScript engine policy as normal Targeted Learning turns. Retrieval thresholds and settings no longer diverge through a hardcoded teacher-only path. Grounding now fails closed when the books database or verifier fails; quoted spans from final answers are checked against the cited chunks.

The query-student model is not claimed to be installed or active by this work. Held-out student-versus-teacher retrieval evaluation, promotion metrics, deployment-hardware latency/RSS, and Arabic MSA/Egyptian/English/code-switch evaluation remain open. Colab is unavailable at the current zero compute-unit balance.

## Voice Mode

The UI sends STT engine/language, auto-correction, auto-speak, TTS speed, voice selection, draft mode and GPU preferences to the gateway. The gateway uses those settings in transcript correction, TTS synthesis and automatic playback control.

The packaged build creates a standalone diveeoi-voice-gateway companion executable and a separate voice-data directory for the Rust sidecar, libraries, installer and model weights. The staged Linux package layout was smoke-tested. The build copies a native Rust sidecar only for the matching host target; cross-platform release jobs must supply each platform's matching sidecar.

Voice source/runtime paths contain no Python STT/TTS process invocation. The ignored local .venv is not proof of a runtime dependency. A full browser getUserMedia → authenticated session → live LLM → audio playback test, formal WER/CER/MOS and controlled latency measurements remain open.

## Coenx Video

Native render calls are serialized so a timed-out render cannot strand a process-wide lock. All 169 package tests pass, including the 8 native MP4 tests.

Coenx output no longer silently falls back to a global directory outside the active project. It now requires a real writable output directory inside the worktree. A virtual or out-of-worktree path is rejected rather than producing an unservable artifact. Actual packaged file-endpoint retrieval still needs an integration run with a real project workspace.

The server-side lesson alias validates that the selected book is attached, the chunk was retrieved in the current session, and the chunk belongs to the book. The .coenx4 manifest records the checked source. This is still not the complete structured interactive lesson/question/citation builder. Full-render performance and cross-renderer visual-parity benchmarks remain open.

## Adaptive Performance

Existing I/O governor semaphores resize on profile updates without interrupting active operations. The tool-execution semaphore follows target changes; PTY tickets can resize TTL/capacity without clearing valid tickets. Diskstats pressure samples are isolated per device, and Linux storage detection follows sysfs partition parents and device-mapper slaves.

Adaptive coverage is still incomplete for every long-lived queue/connection. Static-versus-adaptive stress experiments with p50/p95 latency, throughput, memory and queue-depth measurements remain open.

## Security and dependency fixes

Task webhooks now reject private/reserved DNS answers, pin the validated address into the socket connection, reject redirects, enforce a timeout, and bound response data. The HTTP request tool keeps its abort timeout through body reading, streams under a 64 KiB limit, bounds request input, and blocks redirects.

The MCP SDK is upgraded to 1.32.0, DOMPurify to 3.5.0, cross-spawn to 7.1.1, tar to 8.1.4, Fastify to 5.12.8, and seroval to 1.6.12. Bun's current dependency audit returns zero advisories. Remaining application-level risks are documented in findings.md, notably account-level resource ownership, login throttling, permission/feature parity gaps, and the broader Effect error-boundary migration.

## Release boundary

No commit, push, merge, or branch change has been performed in this verification pass. The root current-target production build was attempted three times. The first exposed and led to a fix for an SDK generator patch incompatibility. The next two retries stopped in packages/server/script/generate-openapi.ts after the process entered Linux D-state during severe system-wide I/O wait (CPU iowait peaked around 76%; I/O PSI remained above 55%). The independent SDK build and its TypeScript compile passed. App/server production bundling is therefore still unverified. Browser microphone round-trip, current-target production build, full server integration suite, Colab quality experiments, and remaining security/feature findings must not be described as completed.
