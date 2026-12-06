# DiveeOI feature status and evidence audit — 2026-12-04

**Source checkpoint:** branch `feature/tl-coenx-binary`, commit `0864839`  
**Scope:** Coenx Video, Targeted Learning, Voice Mode, and Adaptive Performance  
**Full research package:** [`../../reports/scientific-research/00-README.md`](../../reports/scientific-research/00-README.md)  
**Research PDF:** [`../../reports/scientific-research/DiveeOI-Scientific-Research.pdf`](../../reports/scientific-research/DiveeOI-Scientific-Research.pdf)

This is the concise, current engineering-status reference for the four systems. It supersedes older feature-status statements where the two conflict. It does not rewrite dated test reports, incident hand-offs, historical plans, or third-party material.

## Evidence labels

- **Measured:** produced by a stated executable experiment with its conditions recorded.
- **Computed/configured:** derived from current source code or policy settings; not a hardware benchmark.
- **Source audit:** a code-path or integration finding; not automatically a reproduced exploit or production incident.
- **Historical verification:** a test or benchmark from an earlier checkpoint; useful context but not proof about the current runtime.
- **Not measured:** no valid local result was found. Do not turn a proposed experiment into a result in a poster, release note, or product claim.

## Status at a glance

| System               | What exists                                                                                                                                                                                                       | Current evidence                                                                                                                        | Main qualification                                                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Coenx Video          | Shared serializable composition model; standard MP4 and interactive `.coenx4` output; SVG/ImageMagick and optional Rust/Cairo rendering; Canvas/SVG player; 2D physics and projected 3D meshes                    | Fresh live-physics microbenchmark: median `0.0629 ms/step`, 44 bodies, five measured runs                                               | Physics-step time is not full-frame or end-to-end export time. Packaged output-path and lesson-tool integration gaps remain.                           |
| Targeted Learning    | PDF/DOCX/TXT ingestion, OCR path, Arabic normalization, hierarchical chunks, BGE-M3 embeddings, FTS5/BM25 + dense retrieval, RRF, parent expansion, gates, grounding, student memory and optional student encoder | Package tests/typecheck and native tests passed in an earlier audit of this branch; not rerun during this documentation refresh         | No labelled retrieval-quality corpus or local Recall@k/MRR/nDCG/faithfulness result. Several source-scope and verifier failure-mode issues need fixes. |
| Voice Mode           | Vosk partial recognition, Faster-Whisper final refinement, local Supertonic-3 TTS, Arabic/English UI, sentence chunking, draft-first flow, manual Hear and barge-in                                               | Fresh `packages/voice` tests: 18 passed, 0 failed, 40 assertions. Dec 1 QA did not complete the voice WebSocket connection              | No measured WER/CER/MOS or full microphone-to-audible-response E2E result. Global gateway state and direct gateway auth need hardening.                |
| Adaptive Performance | Host/cgroup memory and CPU detection, four profiles, 90-second controller, target interpolation, consumer hooks and I/O pressure governor                                                                         | Fresh tests: 8 passed, 0 failed, 44 assertions. Current host snapshot: 7,165 MB total, 2,514 MB available, 8 cores, HDD → `constrained` | Configured targets are not hard resource caps. Some already-created semaphores/caches do not resize when the profile changes.                          |

## Coenx Video

The composition model is serializable and shared by two different delivery paths. Standard video renders frames and encodes an MP4 with FFmpeg. Interactive output packages a browser player with Canvas/SVG visuals, DOM controls, state, events, scenes, audio, physics, and local assets. The two paths have different performance measures and must not be treated as interchangeable.

**Fresh measured result:** `packages/coenx-video/scripts/bench-live-physics.ts` used 44 bodies, a fixed `1/30 s` timestep, 60 warm-up steps, 900 timed steps, and five samples. Median physics update time was `0.0629 ms/step`; the benchmark recorded 366 collision events. That number describes the physics update path only. It excludes browser rendering, asset decode, paint/compositing, native frame rasterization, FFmpeg encoding, and complete export latency.

An older low-end pass reported `0.0537 → 0.0392 ms/step` (27% faster) with 366 events. It is retained as historical evidence, not compared numerically with the fresh result because the environments and run conditions are not guaranteed to match.

Source-audit findings:

1. In a packaged-binary fallback, the renderer's `$bunfs` output path can resolve beneath `~/.local/share/diveeoi/renders/renders/`, while the session file endpoint serves files under the instance directory. A completed render may therefore not be retrievable through the session endpoint. Audio output path handling is not fully consistent with the video path.
2. `coenx_video_lesson` currently follows the generic CML pack path; it does not independently build a structured lesson or verify retrieval citations. The older lesson builder is not the registered tool path.
3. Tool descriptions mention `coenx_video_preview` and `coenx_video_reference`, but those names are not registered tools in the inspected registry.
4. Renderer telemetry and a reproducible full export benchmark/fixture suite remain incomplete.

**Not measured:** full MP4 throughput, frame-time p50/p95, output-size scaling, visual quality, interactive input latency, and cross-device frame stability. The 60 FPS and 30 FPS budgets are `16.67 ms` and `33.33 ms` per frame, respectively, but the physics benchmark is only one portion of that budget.

See [`coenx-video.md`](../coenx-video.md), [`packages/coenx-video/README.md`](../../packages/coenx-video/README.md), and report `02-coenx-video.md`.

## Targeted Learning

The runtime combines lexical FTS5/BM25 and dense vector candidates using Reciprocal Rank Fusion. BGE-M3 is the indexing teacher; the implementation does not automatically use every BGE-M3 research mode. A student query encoder is only selected when its installed promotion manifest passes the runtime's selection contract.

Current defaults confirmed in `packages/learning/src/settings/defaults.ts` include `minDenseScore = 0.5`, `minFusedScore = 0.1`, `verify = "flag"`, `bm25TopK = 30`, `denseTopK = 30`, `rrfK = 60`, and `finalTopK = 8`. Documentation or comments suggesting different effective thresholds should be treated as stale unless the settings schema/defaults are changed.

Source-audit findings:

1. Book tools accept explicit `bookId`/`bookIds` arguments without consistently intersecting those IDs with the books attached to the active session. Enforce a server-side session/library allow-list in `book_search`, `book_read_section`, `book_outline`, and `book_find_term`.
2. `book_search` directly calls the teacher embedding path, bypassing the selected student/native query-encoder route and some configured retrieval policy. This means the UI-selected encoder is not necessarily used by every search path.
3. The runtime lookup expects the student query encoder under the Targeted Learning model directory's `divee-query-student/` path. The inspected host did not have that runtime installed at the expected location, so automatic selection falls back to BGE-M3. A training artifact elsewhere is not equivalent to an installed/promoted model.
4. The post-answer grounding integration passes chunk identifiers but does not provide the quoted spans needed for meaningful quote verification. Citation requirements are conditional for longer answers, semantic correctness is not proven by reference matching, and verifier/database exceptions are caught with a fail-open `verified: true` outcome. Default verification mode is `flag`, not `retry`.
5. No reproducible, labelled query corpus/evaluation runner was found in the inspected package tree. Functional unit tests are not retrieval-quality evidence.

**Not measured:** Recall@k, MRR@k, nDCG@k, context precision/recall, answer correctness, faithfulness, Arabic dialect retrieval accuracy, or retrieval latency distributions. Create an adjudicated multilingual query set and compare BM25-only, dense teacher, dense student, RRF, parent expansion, and grounding ablations.

See [`targeted-learning.md`](../targeted-learning.md), [`targeted-learning-debugging.md`](../targeted-learning-debugging.md), and reports `03-targeted-learning.md` and `06-methodology-and-experiments.md`.

## Voice Mode

The inspected end-to-end design includes Vosk for streaming partials, Faster-Whisper for final refinement, Supertonic-3 for local speech synthesis, sentence-level chunking, Arabic/English handling, draft-first transcription, manual playback, interruption handling, and an app/session bridge. The Python path remains relevant because the current hybrid final-refinement path starts a Python worker even when the Rust voice sidecar exists.

Fresh unit-test result: `packages/voice` passed 18 tests and 40 assertions across two test files. This verifies the tested chunker/autocorrection behavior, not recognition accuracy, synthesis quality, WebSocket isolation, or the complete microphone → STT → LLM → TTS loop. The Dec 1 browser QA evidence reached the voice UI but the WebSocket did not complete; it reported `VoiceGatewayUnavailable`.

Source-audit findings:

1. `packages/voice/src/server.ts` stores `sessionMode` and runtime configuration globally and broadcasts transcripts, state, and audio through `sendToAll()` to all connected WebSocket clients. This is not session-isolated and risks cross-session delivery when multiple clients share a gateway.
2. The main server's one-time ticket protects its `/voice/ws` route, but the gateway's own WebSocket upgrade path does not independently require that ticket. A directly reachable gateway can bypass the main server's ticket boundary.
3. Tickets are not clearly bound to the intended session, and the listen route accepts a supplied session ID without an evident ownership check.
4. `/voice/say` permits an unauthenticated request when `VOICE_BRIDGE_TOKEN` is unset. The default deployment should bind the gateway to loopback and require a non-empty shared secret for externally managed instances.
5. The app-spawn path refuses to launch the gateway when `process.execPath` is not Bun. A compiled DiveeOI executable therefore cannot automatically start the TypeScript gateway through that path.
6. The UI's `autoCorrect` and TTS speed settings are not fully connected to runtime behavior; `autoCorrect` starts as `true`, and the voice client does not send the configured TTS speed. The selected voice path also needs a full setting-to-runtime audit.

**Not measured:** WER/CER, real-time factor, time-to-first-partial, finalization p50/p95, TTS MOS, first-audio latency, and barge-in stop latency. Evaluate MSA, Egyptian Arabic, English, and code-switching separately. Use ITU-T P.800/P.808-aligned listening protocols for subjective TTS quality.

See [`voice-mode/PLAN.md`](../voice-mode/PLAN.md), [`packages/learning/native/voice/README.md`](../../packages/learning/native/voice/README.md), and report `04-voice-mode.md`.

## Adaptive Performance

The controller samples system resources every 90 seconds. Linux detection uses `/proc/meminfo` and cgroup v1/v2 memory/CPU limits; macOS uses `sysctl`/`vm_stat`; Windows uses OS memory APIs. Profile selection is based on absolute available memory and its ratio to total memory. Pressure demotes on the next sampling cycle; recovery advances at most one tier and requires 15% additional memory headroom plus 0.05 in free-memory ratio. When the profile does not change, targets are smoothed with a 0.3 interpolation factor.

Profile thresholds in `packages/db/src/adaptive/profiles.ts`:

| Profile     |            Available memory |           Available / total |
| ----------- | --------------------------: | --------------------------: |
| Comfortable |                  ≥ 4,608 MB |                       ≥ 60% |
| Balanced    |                  ≥ 3,584 MB |                       ≥ 50% |
| Constrained |                    ≥ 768 MB |                       ≥ 12% |
| Critical    | below constrained threshold | below constrained threshold |

Computed target examples for the inspected host (7,165 MB total, 8 CPU cores, HDD). These are function outputs, not measured process behavior or guaranteed caps:

| Target                        | Comfortable | Balanced | Constrained | Critical |
| ----------------------------- | ----------: | -------: | ----------: | -------: |
| RSS target                    |    2,006 MB | 1,576 MB |    1,146 MB |   645 MB |
| Heap target                   |    1,290 MB | 1,003 MB |      717 MB |   358 MB |
| GC interval                   |        60 s |     30 s |        12 s |      5 s |
| Tool concurrency (CPU-capped) |           8 |        4 |           2 |        1 |
| Task concurrency              |           8 |        2 |           1 |        1 |
| LLM stream buffer             |         400 |      160 |          64 |       32 |
| SSE queue                     |       2,000 |      700 |         400 |      100 |
| WebSocket cap                 |       2,000 |      512 |         400 |      100 |
| PTY ticket capacity           |      10,000 |    2,500 |       1,500 |      250 |
| SQLite cache on HDD           |       64 MB |    64 MB |       48 MB |    16 MB |

The inspected machine snapshot selected `constrained`. RSS/heap targets are soft policy values, not OS-enforced caps. The controller does not presently use CPU PSI, memory PSI, swap pressure, thermal state, GPU VRAM, or user-facing latency as profile-selection signals.

Source-audit findings:

1. `packages/db/src/io/governor.ts` returns an existing semaphore from `semaphoreFor()` without changing its permit count. Its lane record also keeps the original limit. A later `setIoGovernorProfile()` call therefore does not resize already-created I/O semaphores.
2. The tool registry creates its semaphore from the current adaptive target once; it has no demonstrated resubscription/recreation path for later profile changes.
3. The PTY adaptive cache reads targets once. Existing SSE streams keep the queue capacity with which they were created. WebSocket admission checks the current cap for new connections but does not shed existing sockets after a downgrade.
4. The database layer is stronger: it subscribes to target changes and updates SQLite cache/mmap PRAGMAs. Runtime/platform conditions may still constrain the effect of mmap changes.
5. When PSI is unavailable, the diskstats fallback caches pressure globally rather than per device. A short cache window can therefore reuse one device's sample for another device.
6. The root-device parser may misidentify NVMe/MMC partition devices and device-mapper paths. This is a source-level edge case, not reproduced on the inspected SATA host.
7. `docs/optimization.md` and several older summaries used thresholds/targets that no longer match the current source. `profiles.ts` is the source of truth.

Fresh adaptive tests passed 8 tests / 44 assertions. They do not prove dynamic resizing of every consumer or measurable latency improvement under load.

See [`optimization.md`](../optimization.md), [`packages/db/README.md`](../../packages/db/README.md), and report `05-adaptive-performance.md`.

## Verification record and limits

| Check                             | Result                                    | Scope                                                                                            |
| --------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/voice` tests            | 18 passed / 40 assertions                 | Two test files; unit coverage only                                                               |
| Adaptive tests                    | 8 passed / 44 assertions                  | Profile and resource-target behavior                                                             |
| Targeted Learning tests/typecheck | Passed in an earlier audit on this branch | Not rerun in this documentation pass                                                             |
| Native retrieval tests            | 17 passed in an earlier audit             | Native engine unit tests, not relevance quality                                                  |
| Coenx Rust tests                  | 16 passed in an earlier audit             | Native renderer/physics tests; full Bun integration had missing `fontTools` and a render timeout |
| Coenx physics microbenchmark      | Median 0.0629 ms/step                     | Five runs; simulation only                                                                       |
| Voice browser E2E                 | Not passed                                | Dec 1 evidence: `VoiceGatewayUnavailable` before complete WS/audio path                          |

The current package tests and source audit do not establish the whole product as production-ready. Before poster publication, preserve these distinctions:

- **Measured:** 0.0629 ms/step Coenx live-physics median; exact test counts listed above.
- **Computed:** Adaptive thresholds and targets, including the current host's constrained profile.
- **Source-audit findings:** routing, session isolation, output-path, access-scope and dynamic-adaptation issues.
- **Not measured:** retrieval quality, ASR quality, TTS MOS, end-to-end video export performance, and system-level adaptive latency/throughput improvement.

## Literature and reproducibility

The full bibliography and experiment protocols are in [`reports/scientific-research/08-references.md`](../../reports/scientific-research/08-references.md) and [`06-methodology-and-experiments.md`](../../reports/scientific-research/06-methodology-and-experiments.md). Primary topics include BGE-M3, Reciprocal Rank Fusion, RAGAS/ARES, Whisper and Arabic ASR, ITU-T P.800/P.808, Linux PSI/cgroup v2, and self-adaptive systems.

Re-run instructions, raw inventory, measurement log, and verification log live in `reports/scientific-research/raw/`. Recompute adaptive target examples from `packages/db/src/adaptive/profiles.ts`; do not hand-edit them without checking the source.

---

## Implementation follow-up — 2026-12-06

This section supersedes the 2026-12-04 source-audit observations above where noted. The earlier sections remain as a dated snapshot of the initial audit, not a statement of the current checkout.

### Security and output-path repairs

- **Prompt file attachments:** removed the `bypassCwdCheck` override and the no-op read approval callback. File-backed prompt parts now use the real permission service with merged active agent/session rules, so the Read tool's external-directory and read checks run.
- **Voice gateway isolation:** the main server consumes one-time, expiring session-bound tickets; the gateway requires its bridge token, verifies that the requested session matches the ticket-bound session, leases the microphone to one channel, and routes private transcripts/TTS events only to that channel. A single process-wide active microphone session remains the current concurrency limit.
- **Coenx narration:** removed the model-provided gateway URL. The server bridge targets the configured Voice gateway, authenticates with the shared token, and validates a bounded streamed WAV response. The gateway limits the JSON request body to 16 KiB, narration text to 4,000 characters, concurrent renders to two, synthesis time to 60 seconds, and PCM size to 16 MiB.
- **Targeted Learning books:** all five server-side book tools (search, outline, section read, exact-term lookup, book-note read/write) now enforce the server-populated session-attached book set. Explicit search IDs only narrow that set. This is session-scope isolation, not account ownership: private multi-user libraries still need a durable per-user/tenant ownership model.
- **Coenx containers/audio writes:** pack and lesson aliases now request external-directory/edit permission. Server pack calls default to no-overwrite; `overwrite: true` is explicit. The container API writes replacements through a same-directory temporary file and atomic rename. Narration WAV writes follow the same permission and no-overwrite-default policy.

### Follow-up verification

| Check                             |                   Result | What it covers                                                                                   |
| --------------------------------- | -----------------------: | ------------------------------------------------------------------------------------------------ |
| `packages/voice` unit suite       | 33 passed, 87 assertions | Render coordinator limits/cancellation, ticket/access/channel logic, autocorrection and chunking |
| Server Voice bridge test          |  1 passed, 16 assertions | Session bridge behavior, ticket consumption, authenticated fake-gateway WAV request              |
| Server book-access helper         |                 3 passed | Fail-closed behavior and intersection of requested IDs with attached IDs                         |
| Server Read tool tests            | 39 passed, 88 assertions | Existing external-directory/read permission and truncation behavior                              |
| Coenx container tests             |  7 passed, 21 assertions | Container round-trip, no-overwrite default, explicit atomic replacement and symlink protection   |
| Isolated Voice gateway HTTP smoke |                   Passed | Health 200; missing/wrong token 401; invalid JSON/empty text 400; oversized body 413             |
| Two-client Voice WebSocket smoke  |                   Passed | Session spoof rejected; second channel denied while lease held; release and reassignment work    |

The HTTP route smoke test and WebSocket test did not load a real speech model. Real Supertonic synthesis through `/voice/render-audio`, full microphone → STT → LLM → audible TTS browser QA, WER/CER, TTS MOS, and controlled first-audio latency remain unverified. A complete server/app TypeScript project check was not obtained; the earlier combined check reported numerous pre-existing errors in unrelated test/harness code and was stopped rather than left consuming system resources.

See [`Voice package README`](../../packages/voice/README.md), [`Coenx Video README`](../../packages/coenx-video/README.md), [`Voice Mode plan`](../voice-mode/PLAN.md), and the rolling [`repository audit findings`](../../findings.md) for current implementation notes and residual risks.
