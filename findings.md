# Repository Audit Findings

Rolling findings from the repository-wide audit requested on 2026-12-05. Source references are relative to this checkout. “Confirmed” means the behavior is directly visible in the current source. “Conditional” means impact depends on deployment, threat model, or whether the service is shared. These are source-audit results unless a record explicitly says a runtime probe reproduced them.

## Current reconciliation — 2026-12-07

This section supersedes stale status statements in the original rolling entries wherever noted. Source fixes and test evidence are not equivalent to a full deployment/browser integration test.

| Finding | Current status | Evidence/remaining boundary |
|---|---|---|
| F-04 task webhooks | Mitigated in source and socket-smoke tested | Public/reserved DNS rejection, address pinning at connect time, redirects blocked, timeout and bounded response. |
| F-13 HTTP request | Mitigated in source | Timeout covers body read; streamed 64 KiB response cap, 1 MiB request-body cap, header limits and redirect refusal. Standalone policy helpers pass; full server test harness still pending. |
| F-16 task hooks | Mitigated in source | Output-match patterns are individually dispatched; timeout failures dispatch on_timeout. |
| F-17 NVENC detection | Mitigated in source | FFmpeg must both advertise NVENC and successfully initialize a one-frame encode; otherwise CPU fallback. |
| F-24 adaptive tool concurrency | Partially mitigated | Tool semaphore, PTY ticket store and I/O lanes resize live. Other long-lived queues/connections still need a full audit. |
| F-25 Voice settings | Source wiring mitigated | STT engine/language, correction, auto-speak, voice and speed reach gateway code. Browser microphone/LLM/playback E2E remains open. |
| F-26 packaged Voice | Linux companion packaging smoke passed | Gateway executable and voice-data layout build and launch; cross-target Rust sidecars and full main-server launch remain unverified. |
| F-27 grounding | Mitigated in source/tests | Missing DB/verifier failures fail closed; extracted final-answer quotes are matched to cited text. |
| F-32 Coenx lesson | Partially mitigated | Attached-book/current-turn chunk/book membership enforced; full structured lesson builder remains open. |
| F-33 Coenx output | Partially mitigated | Silent global fallback removed; invalid virtual/out-of-worktree path fails closed. Real packaged worktree/file-endpoint test remains open. |
| F-34/F-35/F-36 retrieval and quote verification | Mitigated in source/tests | book_search shares selected encoder/engine/settings; defaults aligned; final-answer quoted spans reach verifier. Student promotion and quality metrics remain open under Retrieval V2. |
| F-37 Voice bridge auth | Mitigated in source/tests | Empty/missing bridge secret is rejected; packaged gateway smoke returned 401 without auth. |
| F-38 Python runtime inference | Mitigated in source | Voice source launches native Rust workers; no Python STT/TTS subprocess path remains. |
| F-39/F-40 adaptive pressure/device detection | Mitigated in source/tests | Per-device diskstats cache; sysfs parent/partition/mapper resolution. |
| F-41 adaptive consumers | Partially mitigated | I/O lanes, tool semaphore and PTY tickets resize live. Full long-lived queue coverage and stress benchmark remain open. |
| F-42 workspace typecheck | Resolved for current workspace | Root Turbo typecheck passed 16/16 tasks across 17 packages. Turbo emits a non-fatal bun.lock parser warning. |
| F-43 Bun dependency advisories | Mitigated for the current JS/TS lock | Bun audit returned zero advisories after frozen/offline install. Rust/Go advisory review remains separate (F-47/F-50/F-54–57). |
| F-44 MCP SDK | Updated, security review still open | SDK is now 1.32.0; the local patch is for session recovery/callTool types, not a demonstrated redirect/OAuth-issuer fix. |
| F-45/F-46 | Dependency versions updated | DOMPurify 3.5.0 and cross-spawn 7.1.1 are locked; current Bun audit reports zero advisories. |
| F-47/F-50 | Open | Rust yanked/unmaintained lockfile entries and Go module advisories have not been re-audited in this checkout. |
| F-48 Python worker provisioning | Mitigated for runtime inference | Voice no longer invokes a Python worker. The ignored .venv is not required by the native inference path; training Python environments remain separate. |
| F-49 Bun/Effect documentation | Updated | README, PROJECT_GUIDE and AGENTS now state Bun 1.4.5 and Effect beta.103. |
| F-51 archive processing | Dependency upgraded; hard resource cap still requires review | tar resolves to 8.1.4; do not treat the version upgrade as proof of a cumulative archive-size/entry cap. |
| F-52/F-53 | Open | Training Python requirements and reproducibility/lock controls remain to be completed. |
| F-54–F-57 | Open | Strict Clippy and native Voice/Retrieval Rust coverage remain outstanding. |

The package-level test counts and current-target build/browser/Colab boundaries are recorded in docs/research/FEATURE_STATUS_2026-12-07.md. No commit, push or merge has been performed.

## Security and privacy

### F-01 — Authenticated prompt file parts bypass read permission and project-root checks — High [MITIGATED 2026-12-06]

**Original source defect confirmed; current mitigation is source-verified.** File-backed prompt parts no longer set `bypassCwdCheck`, and the synthetic Read context no longer supplies an always-successful permission callback. It now calls the actual `Permission.Service.ask` with the active agent/session rules. The Read tool therefore performs both the project/external-directory check and the normal read permission request. This closes the source-level bypass. A dedicated prompt-attachment permission integration test has not yet been added.

Evidence: [current prompt file handling](packages/server/src/session/prompt.ts#L930-L965), [Read tool permission boundary](packages/server/src/tool/read.ts#L255-L265).

### F-02 — JWT authentication does not create per-user resource ownership — High if account mode is intended to isolate users

**Conditional multi-user isolation issue.** The HTTP authorization middleware verifies a bearer access token and then continues without attaching the token subject to the request context. Session listing and config handlers operate on instance-wide services. Thus valid accounts appear to share the same server sessions and configuration. This is a material privacy/control issue if JWT/account mode is meant to provide tenant isolation; if the product intends one shared server workspace, that contract needs to be explicit.

Evidence: [JWT authorization branch](packages/api/src/middleware/authorization.ts#L79-L89), [shared session listing](packages/server/src/server/routes/instance/httpapi/handlers/session.ts#L67-L77), [shared config handlers](packages/server/src/server/routes/instance/httpapi/handlers/config.ts#L16-L24).

### F-03 — Voice gateway has unauthenticated WebSocket access and global cross-client state — High when reachable by multiple users or from an untrusted network [MITIGATED 2026-12-06; CONCURRENCY LIMIT REMAINS]

**Original exposure paths were confirmed; current isolation controls are source-verified and locally exercised.** The main server issues single-use, expiring tickets bound to a session. Its WebSocket proxy consumes the ticket and passes the resulting session/channel identity upstream. The gateway requires the shared bridge token, rejects session IDs that do not match the authenticated ticket context, leases the microphone to one active channel, and routes private transcript/TTS messages only to that channel. The browser now handles session-rejection messages. A local two-client test rejected session spoofing, rejected a second microphone lease, and verified lease release/reassignment. Direct unauthenticated and wrong-token gateway upgrades returned 401.

The gateway still uses one process-wide active `sessionMode` and therefore supports only one active microphone-owning channel at a time. This is now a deliberate concurrency limit rather than an unauthenticated cross-client data path. Global broadcasts remain for non-session readiness/cloud status messages; private transcript and audio payloads use channel routing. External gateway deployments must keep the bind private and configure the same non-empty `VOICE_BRIDGE_TOKEN` on both processes.

Evidence: [ticket/session/channel checks](packages/voice/src/access.ts), [main-server ticket consumption](packages/server/src/server/routes/instance/httpapi/handlers/voice.ts#L69-L85), [gateway upgrade](packages/voice/src/server.ts#L597-L612) and [session-listen checks](packages/voice/src/server.ts#L843-L869), [private channel routing](packages/voice/src/access.ts#L89-L107), [client session-error handling](packages/app/src/components/prompt-input/voice.ts#L188-L200), [bridge test](packages/server/src/voice/bridge.test.ts) and [gateway access tests](packages/voice/src/access.test.ts).

### F-04 — Task webhook hooks can make unrestricted server-side POST requests — Medium [MITIGATED 2026-12-07]

**Confirmed source behavior; requires a task configured with a webhook action.** Hook payloads are passed directly to fetch. There is no host allowlist, request timeout, response-size bound, or redirect restriction in this call. An authenticated task creator can target loopback, private-network, or cloud metadata services reachable by the server; recurring tasks can repeat the request. Response text is fully read before the returned string is sliced.

Evidence: [task webhook dispatch](packages/server/src/task/runner.ts#L109-L118).

### F-05 — Coenx TTS tool accepts a model-provided gateway URL and buffers the full response — Medium [MITIGATED 2026-12-06]

**Original source defect confirmed; current path is source-verified and bridge/HTTP-smoke tested.** The model-facing `gatewayUrl` parameter and direct fetch have been removed. The tool calls the main server's Voice bridge, which targets the configured gateway itself and sends the bridge secret. The gateway's `/voice/render-audio` route requires that secret, limits raw request bodies to 16 KiB and text to 4,000 characters, caps concurrent jobs at two, enforces a 60-second worker deadline and caps PCM at 16 MiB. The server bridge independently caps the streamed WAV response at 16 MiB plus header bytes, checks the content type and RIFF/WAVE header, and has an outer 65-second timeout. Mock bridge tests and a live local HTTP smoke test passed. Actual Supertonic synthesis through this endpoint has not yet been measured.

Evidence: [Coenx tool schema/bridge call](packages/server/src/tool/coenx-video.ts#L413-L480), [authenticated bounded endpoint](packages/voice/src/server.ts#L614-L670), [bridge destination and streamed response cap](packages/server/src/voice/bridge.ts#L251-L326), [coordinator tests](packages/voice/src/render-audio.test.ts), [bridge test](packages/server/src/voice/bridge.test.ts).

### F-06 — Credentialed CORS trusts every private IPv4 origin — Medium, deployment-dependent

**Confirmed source behavior.** The CORS helper automatically accepts origins in RFC1918 private IPv4 ranges and carrier-grade NAT, and the HTTP API enables credentialed CORS. An attacker-controlled web origin hosted on a trusted private address may be able to issue credentialed browser requests to a server on the same network. This depends on browser authentication state, network layout, and server exposure.

Evidence: [private-origin allow rule](packages/api/src/cors.ts#L11-L20), [private address ranges](packages/api/src/cors.ts#L37-L50), [credentials enabled](packages/server/src/server/routes/instance/httpapi/server.ts#L78-L85).

### F-07 — Basic credentials are accepted in an auth_token query parameter — Medium

**Confirmed source behavior.** The authorization path decodes auth_token from the URL before checking the Authorization header. Query strings can be retained by access logs, browser history, copied links, and referrers, which increases credential exposure risk.

Evidence: [query credential parsing](packages/api/src/middleware/authorization.ts#L10-L39).

### F-08 — No application-level login/register throttling was found — Medium if auth routes are internet-exposed

**Source-audit result; infrastructure rate limits were not inspected.** AuthHandler validates credentials and performs account operations but contains no per-IP/account attempt limiter. If public auth routes are exposed without gateway-level limits, password guessing and registration abuse remain possible. A deployment proxy may provide limits, but that is not enforced by this handler.

Evidence: [auth registration handler](packages/api/src/handlers/auth.ts#L59-L106); login handler is in the same file.

### F-09 — First account receives administrator privileges while the instance has no users — Medium, bootstrap-window risk

**Confirmed intentional bootstrap behavior; deployment-dependent risk.** Registration atomically claims first-admin status when no users exist. The conditional insert prevents two simultaneous first admins, but an internet-facing instance exposed before an operator provisions the initial account can be claimed by the first registrant. The safer deployment sequence is to bind/provision before public exposure.

Evidence: [registration gate and first-admin claim](packages/api/src/handlers/auth.ts#L86-L118).

### F-10 — Local Codex OAuth callback can cancel an active flow without validating state — Medium availability issue

**Confirmed source behavior; local/network reachability required.** The callback rejects the pending flow on an error or missing code before checking OAuth state, and /cancel unconditionally rejects the global pending flow. The callback server calls listen without a loopback bind address. This permits cancellation of an in-progress login if an attacker can reach the callback listener. No token theft was established; the successful callback does compare state and uses PKCE.

Evidence: [callback error handling and state validation](packages/server/src/plugin/openai/codex.ts#L245-L279), [/cancel route and listener bind](packages/server/src/plugin/openai/codex.ts#L293-L312), [single global pending flow and timeout](packages/server/src/plugin/openai/codex.ts#L322-L345).

### F-11 — Targeted Learning book tools do not validate requested book IDs against a caller-owned set — Medium if books are private [SESSION-SCOPED MITIGATION 2026-12-06]

**Session-scope bypass is closed in the server tool path; account ownership remains unresolved.** A shared helper now reads only server-populated `ctx.extra.bookIds`. `book_search` intersects model-supplied IDs with that attached set; `book_outline`, `book_read_section`, `book_find_term`, `book_note_read`, and `book_note_write` reject IDs absent from it. The session tool context gets those IDs from `session.metadata.targetedLearning.bookIds`, populated by the `@book:` attachment resolver. Three helper tests pass. This prevents a tool call in one session from expanding its read scope to arbitrary IDs.

This does not prove per-account ownership: if users can attach any book ID from an instance-shared library, the attachment mechanism may still expose books that should belong to another account. A durable account/tenant ownership model and integration tests through the actual tool handlers are still needed if book privacy is a product requirement.

Evidence: [trusted session context](packages/server/src/session/tools.ts#L51-L63), [attachment resolver](packages/learning/src/session/turn.ts#L33-L40;#L61-L90), [shared access helper](packages/server/src/tool/learning/book-access.ts) and [helper tests](packages/server/src/tool/learning/book-access.test.ts), [guarded search tool](packages/server/src/tool/learning/book-search.ts), [section reader](packages/server/src/tool/learning/book-read-section.ts), [outline tool](packages/server/src/tool/learning/book-outline.ts), [term lookup](packages/server/src/tool/learning/book-find-term.ts), and [book-note tools](packages/server/src/tool/learning/memory-tools.ts).

### F-12 — Student memory defaults to one global learner identity — Medium if multiple learners share the server

**Confirmed source behavior; impact depends on tenancy.** Memory persistence defaults missing studentId to the literal default identity, initializes that profile globally, and prompt context reads that identity by default. Server tools do not appear to derive the student identity from an authenticated account. Memories written in one user/session can influence another user's later prompts and expose personal learning history.

Evidence: [default learner ID](packages/learning/src/memory/service.ts#L24-L30), [student DB initialization](packages/learning/src/memory/service.ts#L96-L105), [default list/profile reads and writes](packages/learning/src/memory/service.ts#L121-L127), [write identity fallback](packages/learning/src/memory/service.ts#L151-L172), [prompt profile](packages/learning/src/memory/service.ts#L198-L215), [tool calls](packages/server/src/tool/learning/memory-tools.ts#L20-L59).

### F-13 — HTTP request tool timeout ends before response body reading, and body is unbounded — Medium denial-of-service risk [MITIGATED 2026-12-07]

**Confirmed source behavior; tool permission/host reachability still applies.** The abort timer is cleared as soon as fetch returns response headers. response.text() then reads the complete body before the 64 KiB display truncation. A slow or very large response can therefore exceed the advertised timeout and consume substantial memory.

Evidence: [timeout lifecycle and fetch](packages/server/src/tool/machine/http-request.ts#L107-L122), [unbounded body read and later truncation](packages/server/src/tool/machine/http-request.ts#L138-L143).

### F-14 — MCP resource prompt parts select a configured client and URI without an apparent per-user policy check — Medium, conditional confused-deputy risk

**Conditional source-audit concern.** Prompt resource parts are routed to an MCP client selected from configured clients, with a caller/model-selected URI. If an untrusted caller or model can construct these parts while the configured MCP client has privileged access, the server may act as a confused deputy. Need a runtime/API threat-model check to establish reachability and user expectations before treating this as exploitable.

Evidence: [prompt resource handling](packages/server/src/session/prompt.ts#L853-L870), [MCP client resource read](packages/server/src/mcp/index.ts#L710-L717).

### F-15 — Development mode falls back to a known Basic password while the server binds all interfaces — Medium if exposed on a LAN

**Confirmed defaults; deployment-dependent.** Non-production auth defaults to the password divee, and main.ts binds 0.0.0.0 unless HOST is overridden. A development server reachable by another LAN host may therefore be accessible with a known credential. Production password defaults are not the same; production must use explicit strong credentials.

Evidence: [development auth default](packages/api/src/auth.ts#L31-L55), [server bind defaults](packages/server/src/main.ts#L23-L31).

## Correctness and feature-completeness gaps

### F-16 — Task hook schema advertises triggers the runner never dispatches — Medium [MITIGATED IN SOURCE 2026-12-07]

**Confirmed logic gap.** The schema accepts on_timeout and on_output_match, and carries a pattern field, but the runner dispatches only on_complete and on_fail. There is no observed timeout or output-match path, so those configured hooks are inert.

Evidence: [accepted trigger schema](packages/api/src/groups/task.ts#L38-L44), [only complete/fail dispatch](packages/server/src/task/runner.ts#L190-L200).

### F-17 — Coenx hardware encoder detection checks FFmpeg build support, not an available GPU — Medium [MITIGATED IN SOURCE 2026-12-07]

**Confirmed and reproduced in the CPU-only Colab environment.** The probe selects NVENC when h264_nvenc appears in ffmpeg -encoders. That proves the encoder was compiled in, not that CUDA/NVENC hardware is accessible. The test VM's FFmpeg advertised NVENC but failed with “Cannot load libcuda.so.1”, causing native renders to fail instead of falling back to libx264. DIVEEOI_GPU=off forces software encoding.

Evidence: [encoder probe](packages/coenx-video/src/render/native-video.ts#L44-L61), [encoder selection](packages/coenx-video/src/render/native-video.ts#L149-L185).

### F-18 — Standard-render tests resolve relative outputs outside their declared project root — Medium test reliability gap

**Confirmed test/setup mismatch.** Tests create a temporary projectRoot, then pass a relative outputPath. The standard renderer resolves relative outputs against process.cwd and then requires the output to remain within projectRoot. Since the test process remains in the package directory, the containment check rejects the output before rendering. This explains the five standard-render fixture failures on the test VM. The native renderer uses a different relative-path rule; its observed post-build failures were the NVENC issue above, not this fixture mismatch.

Evidence: [standard output resolution](packages/coenx-video/src/render/standard.ts#L37-L49), [containment check](packages/coenx-video/src/render/standard.ts#L165-L174), [temporary projectRoot and relative outputs](packages/coenx-video/test/standard-render.test.ts#L12-L20).

### F-19 — File API symbol search and status handlers return empty placeholders — Low/Medium

**Confirmed incomplete feature.** The endpoints return success-shaped empty arrays without implementing symbol search or status reporting. Clients cannot distinguish “there is no result” from “not implemented”.

Evidence: [findSymbol stub](packages/server/src/server/routes/instance/httpapi/handlers/file.ts#L62-L64), [status stub](packages/server/src/server/routes/instance/httpapi/handlers/file.ts#L127-L137).

### F-20 — V2 session wait is explicitly unavailable — Medium feature gap

**Confirmed source behavior.** The API handler delegates to `session.wait`; the V2 session implementation first checks that the session exists and then always raises `OperationUnavailableError("wait")`. The HTTP handler maps that to 503. This is not just a comment in the Coenx live test.

Evidence: [V2 session wait implementation](packages/db/src/session.ts#L443-L446), [HTTP 503 mapping](packages/api/src/handlers/session.ts#L153-L170), [live test note](packages/server/script/coenx-e2e-live.ts#L140-L142).

### F-21 — Provider-history lowering rejects unresolved remote/managed URI outputs — Medium feature gap

**Confirmed deferred behavior.** The code explicitly leaves remote and managed URIs unmaterialized before provider-history lowering, where unresolved URIs are rejected rather than converted into media bytes. Tool output involving remote media may therefore fail when replayed to providers.

Evidence: [provider history lowering TODO](packages/db/src/session/runner/to-llm-message.ts#L39-L47).

### F-22 — File mutations lack multi-file atomicity, crash recovery, undo, and V2 watcher/LSP/formatter integrations — Medium feature debt

**Explicitly deferred in source.** Multiple file edits apply sequentially and can report partial application. Formatter, watcher events, snapshots/undo, LSP diagnostics, multi-file rollback, and durable side-effect recovery remain unimplemented.

Evidence: [edit tool TODOs](packages/db/src/tool/edit.ts#L83-L88), [write tool TODOs](packages/db/src/tool/write.ts#L40-L44), [mutation transaction/recovery TODOs](packages/db/src/file-mutation.ts#L195-L204).

### F-23 — V2 shell has documented parity and lifecycle gaps — Medium feature/dependability debt

**Explicitly deferred in source; not established as a permission bypass.** The minimal shell notes missing parser-based approval analysis, Bash arity approvals, Windows-specific execution, plugin environment augmentation, durable job/progress support, background-job authorization/recovery, process-group coverage, binary-output handling, and managed full-output storage. These can cause incomplete controls or reduced functionality relative to the legacy shell; the current audit did not prove an exploitable permission bypass.

Evidence: [V2 shell parity TODOs](packages/db/src/tool/bash.ts#L76-L105).

### F-24 — Adaptive tool concurrency is created once and does not track later profile changes — Low/Medium performance logic gap [PARTIALLY MITIGATED 2026-12-07]

**Confirmed source wiring; user-visible impact depends on adaptive profile changes.** Registry creation calls useAdaptiveTargets once to create a semaphore. Since the semaphore is long-lived, later adaptive target changes do not resize that permit count, even though the adaptive service supports reading current targets.

Evidence: [tool semaphore construction](packages/server/src/tool/registry.ts#L99-L108), [adaptive target helpers](packages/db/src/adaptive/hooks.ts#L6-L29).

### F-25 — Voice settings do not fully reach the session voice path — Low/Medium feature mismatch [SOURCE WIRING MITIGATED 2026-12-07]

**Source-audit result.** The prompt-input session voice request hard-codes autoCorrect true and does not send the configured speed/steps values, while settings expose autocorrect and TTS speed. The setting can therefore appear to have no effect on this path.

Evidence: [session voice request](packages/app/src/components/prompt-input/voice.ts#L255-L279), [settings controls](packages/app/src/components/settings-v2/voice.tsx#L34-L100).

### F-26 — Packaged server cannot auto-start the bundled voice gateway — Medium packaging gap [LINUX PACKAGING SMOKE PASSED 2026-12-07; CROSS-TARGET PENDING]

**Confirmed source incompatibility; packaged runtime check pending.** Gateway startup requires process.execPath to contain “bun” and requires a TypeScript gateway source file. The packaged server executable is a compiled binary and does not satisfy the Bun-path check. Without an externally configured gateway, voice startup will fail in the standalone package.

Evidence: [gateway spawn guard](packages/server/src/voice/bridge.ts#L65-L84).

### F-27 — Targeted Learning grounding is advisory and fails open on missing verifier/data — Medium feature-integrity gap [MITIGATED IN SOURCE/TESTS 2026-12-07]

**Confirmed source behavior.** If the book DB is unavailable, verification returns verified=true. Answers without citations up to 240 characters are also marked verified. The verifier checks citation existence/retrieval, quoted-span substring and numeric figures, but does not evaluate semantic entailment. Default flag mode can annotate but does not block unsupported answers. A separate prompt path catches import/verifier errors and treats the answer as verified.

Evidence: [fail-open post processor](packages/learning/src/grounding/post.ts#L59-L87), [citation/numeric checks](packages/learning/src/grounding/verifier.ts#L88-L130), [prompt verifier failure handling](packages/server/src/session/prompt.ts#L2078-L2095).

### F-28 — Built-in tool registration layer is incomplete relative to the full tool catalogue — Low, consumer-dependent

**Source-audit concern requiring layer-consumer confirmation.** The static Location-scoped built-in layer omits task, LSP, repo_clone, repo_overview, plan_exit and Rune registrations, while those tools exist or are registered through other layers. This is incomplete parity only where a consumer expects this layer alone to supply the whole catalogue.

Evidence: [built-in tool list](packages/db/src/tool/builtins.ts#L25-L40).

### F-29 — Student model artifact mismatch is present in existing research notes, not freshly checked at runtime — Unverified

**Historical/source-record item.** The previous feature investigation recorded a mismatch around the student-model artifact. It has not yet been revalidated in this audit. Keep separate from runtime findings until the artifact, manifest, and loader are checked directly.

### F-30 — Legacy TUI HTTP API and plugin export remain despite the supplied guide saying the TUI was removed — Low/Medium product-surface and documentation mismatch

**Confirmed in the checked source tree.** The instance API still imports and registers TuiApi; the server still registers tuiHandlers; the plugin package still exports ./tui. This does not prove a complete TUI client exists, but the statement that all TUI code/routes are gone is inaccurate for this tree. The routes remain behind the normal API authorization middleware. Decide whether these are intentional compatibility endpoints or dead surface and update the project guide or implementation accordingly.

Evidence: [TUI API registration](packages/server/src/server/routes/instance/httpapi/api.ts#L52-L69), [TUI handler registration](packages/server/src/server/routes/instance/httpapi/server.ts#L118-L130), [TUI route middleware and group](packages/server/src/server/routes/instance/httpapi/groups/tui.ts#L175-L200), [TUI plugin export](packages/plugin/package.json#L11-L18).

### F-31 — Coenx server-side pack writes skip edit approval and can replace an existing container — Medium, with prompt-injection/data-loss potential [MITIGATED 2026-12-06]

**Original source behavior confirmed; current server tool path and container API are source-verified, with packer regression tests.** Both server pack aliases now request external-directory permission when needed and edit permission for the final output path. The server tool passes `overwrite: false` by default, so an existing container is preserved unless `overwrite: true` is explicit. Explicit replacement uses a same-directory temporary file and atomic rename; it does not follow a symlink at the destination. The container suite passes 7 tests / 21 assertions, including preserve-existing, explicit-overwrite and symlink-target protection. The server ToolRegistry permission round-trip itself has not been exercised end-to-end.

Evidence: [server pack permission flow](packages/server/src/tool/coenx-video.ts#L350-L405), [side-effect-free output-root resolution](packages/server/src/tool/coenx-video.ts#L89-L105), [atomic container write](packages/coenx-video/src/container/pack.ts#L230-L255), [overwrite regression](packages/coenx-video/test/container.test.ts#L97-L144), [normal write approval](packages/server/src/tool/write.ts#L59-L70).

### F-32 — The server's `coenx_video_lesson` name maps to a generic pack alias, not the grounded lesson builder — Medium feature and contract mismatch [PARTIALLY MITIGATED 2026-12-07]

**Confirmed for the server ToolRegistry path.** Its lesson alias reuses the generic CML packer: it strips `lesson`, `bookId`, and `chunkId` before packing, then returns those values only as tool-result metadata. It does not create the lesson/questions/citations contract or write those fields into the container manifest. A separate DB/V2 implementation under the same tool name builds the structured interactive lesson and requires citations, so behavior differs by tool assembly path.

Evidence: [server registry selects local lesson alias](packages/server/src/tool/registry.ts#L122-L131), [server pack parameters and discarded fields](packages/server/src/tool/coenx-video.ts#L307-L350), [full DB/V2 lesson schema and composition](packages/db/src/tool/coenx-video-lesson.ts#L37-L86), [V2 packing and permission check](packages/db/src/tool/coenx-video-lesson.ts#L139-L190).

### F-33 — Packaged Coenx output fallback places artifacts outside the instance tree — Medium, packaged-binary path [PARTIALLY MITIGATED 2026-12-07]

**Source-confirmed path mismatch; packaged UI retrieval not runtime-probed yet.** When the instance directory is a `/$bunfs...` path, Coenx writes under `$HOME/.local/share/diveeoi/renders/renders/` and reports a relative path from the virtual instance directory. The file-content route resolves requested paths against the instance directory and rejects paths escaping it. The artifact therefore is not addressable through the normal instance file route in that packaged-binary case, even though the tool reports success.

Evidence: [fallback root and virtual path handling](packages/server/src/tool/coenx-video.ts#L78-L101), [reported instance-relative path](packages/server/src/tool/coenx-video.ts#L125-L147), [file route containment check](packages/server/src/server/routes/instance/httpapi/handlers/file.ts#L96-L100).

### F-34 — `book_search` bypasses the selected Targeted Learning query encoder and retrieval settings — Medium retrieval consistency gap [MITIGATED IN SOURCE/TESTS 2026-12-07]

**Confirmed source difference; quality impact not measured.** The standalone `book_search` tool invokes the teacher `embed()` service directly and hardcodes top-k, rewrite, weighting, and gate values. The main Targeted Learning turn flow prepares the configured query encoder and obtains encoder-specific gate thresholds. Search through the tool can therefore use different model/calibration and retrieval behavior from session grounding.

Evidence: [tool embedding and fixed retrieval inputs](packages/server/src/tool/learning/book-search.ts#L50-L90), [session encoder selection](packages/learning/src/session/turn.ts#L207-L243).

### F-35 — Targeted Learning defaults contradict the documented recalibrated fallback thresholds — Medium retrieval quality risk [MITIGATED IN SOURCE/TESTS 2026-12-07]

**Confirmed configuration mismatch; measured quality impact remains unknown.** The turn flow's comments describe teacher fallback thresholds of 0.7 dense and 0.030 fused, but it reads values from `withDefaults(input.settings)` before those fallbacks. The settings schema and defaults currently supply 0.5 and 0.1, so those lower defaults win unless the selected encoder provides its own thresholds. `book_search` independently hardcodes the same 0.5/0.1 pair.

Evidence: [turn gate selection](packages/learning/src/session/turn.ts#L263-L277), [settings defaults](packages/learning/src/settings/defaults.ts#L86-L90), [settings schema defaults](packages/learning/src/settings/schema.ts#L551-L569), [book-search gate](packages/server/src/tool/learning/book-search.ts#L76-L87).

### F-36 — Grounding's quoted-span verifier receives no quoted span on the final answer path — Medium verification gap [MITIGATED IN SOURCE/TESTS 2026-12-07]

**Confirmed source behavior.** The post-processor constructs each `Citation` with only its chunk ID. The verifier initializes `quotedSpanMatches` to true and checks text only when `citation.quotedSpan` exists. Thus the final-answer flow never exercises the quoted-span check; chunk existence, retrieval membership, and numeric checks still run, but the quoted text itself is not validated.

Evidence: [citation construction](packages/learning/src/grounding/post.ts#L90-L96), [conditional quoted-span check and result](packages/learning/src/grounding/verifier.ts#L95-L128).

### F-37 — Voice bridge ingestion is unauthenticated when `VOICE_BRIDGE_TOKEN` is unset — Medium, reachable gateway only [MITIGATED IN SOURCE 2026-12-07]

**Confirmed source behavior; network exposure depends on the gateway bind address and deployment.** `/voice/say` checks the shared token only when the configured token is non-empty. The source comment calls the unset mode “localhost open”; the main server generates a token for a gateway it spawns, while externally managed gateways require the operator to set the same token. Do not expose an externally managed gateway with this variable unset.

Evidence: [optional token check](packages/voice/src/server.ts#L540-L545), [token setup and external-gateway contract](packages/server/src/voice/bridge.ts#L35-L40).

### F-38 — Voice's Whisper refinement still launches a Python worker with the native backend — Medium deployment completeness gap [MITIGATED IN SOURCE 2026-12-07]

**Confirmed source behavior.** Selecting the Whisper STT engine starts `python/stt_whisper_worker.py` regardless of whether the native Rust voice backend is active; the native backend is used for Vosk partials and TTS. A deployment that installs only the native binary and Rust runtime will not have the advertised Whisper refinement path available.

Evidence: [Whisper worker spawn](packages/voice/src/server.ts#L214-L223), [native/Python TTS selection](packages/voice/src/server.ts#L386-L395), [Whisper engine dispatch](packages/voice/src/server.ts#L590-L607).

### F-39 — Adaptive I/O pressure cache reuses one device's sample for every device — Low/Medium performance correctness gap [MITIGATED IN SOURCE/TESTS 2026-12-07]

**Confirmed source behavior; most visible when Linux PSI is unavailable and diskstats is used.** `sampleIoPressure(deviceMajorMinor)` returns one module-global cached sample without keying it by device. A recent sample for one device can therefore be returned to a request for another device during the two-second TTL, even though the fallback sampler accepts a device selector.

Evidence: [global cache](packages/db/src/io/pressure.ts#L148-L150), [device-insensitive cache lookup and write](packages/db/src/io/pressure.ts#L224-L231).

### F-40 — Linux root rotational-device detection strips NVMe/MMC partition names incorrectly — Low adaptive-profile accuracy gap [MITIGATED IN SOURCE/TESTS 2026-12-07]

**Source-confirmed edge case, not reproduced on the Colab VM.** The parser removes trailing digits from a root block-device name. For `/dev/nvme0n1p2` it produces `nvme0n1p`, and for `/dev/mmcblk0p2` it produces `mmcblk0p`; those are not `/sys/block` device directory names. Device-mapper roots are not resolved to their backing device either. Disk type can remain unknown or be misclassified on those systems.

Evidence: [root-device selection and partition stripping](packages/db/src/adaptive/detect.ts#L170-L186).

### F-41 — Adaptive resource targets are startup snapshots for several long-lived consumers — Low/Medium profile-change mismatch [PARTIALLY MITIGATED 2026-12-07]

**Confirmed source behavior.** `makeAdaptiveLayer` reads targets once at layer initialization. The PTY ticket cache therefore keeps its original TTL/capacity. Each SSE connection creates a queue using the current target, but an already-open queue does not resize. WebSocket admission checks the current cap for new connections and leaves existing connections open when the cap falls. Tool concurrency is similarly initialized once in the registry (F-24).

Evidence: [startup-only adaptive layer](packages/db/src/adaptive/hooks.ts#L19-L29), [PTY cache construction](packages/db/src/pty/ticket.ts#L42-L61), [per-connection SSE queue](packages/server/src/server/routes/instance/httpapi/handlers/event.ts#L26-L38), [WebSocket admission check](packages/server/src/server/routes/instance/httpapi/websocket-tracker.ts#L17-L33), [tool semaphore](packages/server/src/tool/registry.ts#L99-L108).

### F-42 — Repository-wide typecheck is red on the tested commit — High release-blocking correctness signal [RESOLVED FOR CURRENT WORKSPACE 2026-12-07]

**Reproduced in the clean Colab clone.** `bun turbo typecheck --concurrency=1 --continue=always` passed 14 of 15 tasks and failed `@diveeoi/server#typecheck` with 41 diagnostics across 10 files, including 10 production-source diagnostics. This is a verification/build blocker even where current Bun transpilation succeeds; the detailed file list and tool output are in [records.md](records.md#typecheck).

### F-43 — Bun dependency audit reports 252 advisories, including production critical and high findings — Critical upstream advisories; application reachability varies [CURRENT BUN AUDIT CLEAN 2026-12-07]

**Reproduced against the frozen Bun dependency tree in Colab; exploitability and runtime reachability were not assessed.** `bun audit --json` reported 252 advisory records across 44 package names. `bun audit --production --json` reported 224 across 36 package names: 5 critical, 96 high, 101 moderate, and 22 low. Critical production advisories affect resolved `cross-spawn@7.0.6`, `proxy-addr@2.0.7`, `seroval@1.3.2` (two records), and `tar@7.5.17`; a sixth critical record affects dev-only `shell-quote@1.8.4`. The full package/version/advisory-ID inventory is in [records.md](records.md#bun-dependency-audit). These are dependency-level alerts; each needs reachability and fix-version triage before assigning application impact.

### F-44 — MCP client SDK permits credential-bearing cross-origin redirects and attacker-selected OAuth issuers — High, conditional on untrusted remote MCP servers [SDK UPDATED; SECURITY REVIEW OPEN 2026-12-07]

**Confirmed vulnerable dependency and matching application call paths; exploitability requires a malicious/compromised remote MCP server and credentials in the flow.** The lock resolves `@modelcontextprotocol/sdk@1.29.0`. The server constructs `StreamableHTTPClientTransport` and `SSEClientTransport` with configured custom headers and an OAuth provider, and its explicit OAuth-authentication flow also connects a streamable HTTP transport with that provider. GitHub advisories GHSA-6prh-2h8m-c8cw and GHSA-6qxp-vccf-f47h cover these SDK client features and versions; a remote MCP server can redirect requests so custom headers/body or stored OAuth credentials reach a different origin. This applies when operators connect to an MCP server they do not fully trust while secrets or tokens are available. Upgrade to a fixed SDK release and/or constrain redirects and issuer trust. The separate SDK advisories for MCP server-side transports and experimental task ownership were not attributed here because this repository imports and uses client transports.

Evidence: [remote client transports and custom headers](packages/server/src/mcp/index.ts#L238-L273), [OAuth-authenticated transport](packages/server/src/mcp/index.ts#L735-L778), [cross-origin redirect advisory](https://github.com/advisories/GHSA-6prh-2h8m-c8cw), [OAuth credential destination advisory](https://github.com/advisories/GHSA-6qxp-vccf-f47h).

### F-45 — DOMPurify 3.3.1 is in a published XSS-affected range at the Markdown sanitization boundary — Moderate dependency risk; exact UI exploitability not reproduced [DEPENDENCY UPDATED 2026-12-07]

**Confirmed vulnerable resolved version and direct sanitizer use; exploitability through the app's exact insertion context remains conditional.** `@diveeoi/ui` pins `dompurify@3.3.1`, and Markdown output is passed through it before later being assigned as HTML. GHSA-v2wj-7wpq-c8vv lists versions through 3.3.1 as affected by an attribute-sanitization bypass involving raw-text elements, and fixes it in 3.3.2. The audited Markdown path returns a sanitized string and inserts it into a normal container; the advisory describes exploitation when output is embedded in an unprotected raw-text context. I did not reproduce the advisory payload through the app's actual container, so this is a security dependency finding and an urgent upgrade candidate, not a confirmed app-level XSS exploit.

Evidence: [resolved DOMPurify version](packages/ui/package.json#L64-L68), [Markdown sanitizer and config](packages/ui/src/components/markdown.tsx#L73-L89), [sanitization before insertion](packages/ui/src/components/markdown.tsx#L493-L496), [rendered HTML insertion](packages/ui/src/components/markdown.tsx#L620-L635), [affected-version advisory](https://github.com/advisories/GHSA-v2wj-7wpq-c8vv).

### F-46 — `cross-spawn@7.0.6` has a Windows batch-argument command-injection advisory — Critical upstream, conditional application exposure [DEPENDENCY UPDATED 2026-12-07]

**Confirmed vulnerable package, with affected behavior restricted to Windows and batch-file execution.** `cross-spawn@7.0.6` is resolved directly and is used by the shared process spawner and server process utility. GHSA-ghv9-86vm-4v8m says versions before 7.1.0 can mishandle crafted arguments when an untrusted argument is passed to a non-`node_modules/.bin` `.bat`/`.cmd` command on Windows. Most ordinary Unix execution is outside the advisory, and the shell execution path passes a shell option, which the advisory excludes. The generic process and configured MCP/LSP command paths can launch arbitrary command names, but this audit did not prove a remotely attacker-controlled argument reaches an affected Windows batch file. Upgrade to 7.1.0 or ensure commands/arguments crossing that boundary are trusted and validated.

Evidence: [resolved package version](package.json#L72-L80), [shared cross-spawn call](packages/db/src/cross-spawn-spawner.ts#L266-L274), [server process utility](packages/server/src/util/process.ts#L59-L69), [Windows shell invocation](packages/server/src/tool/shell.ts#L304-L321), [upstream advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).

### F-47 — Rust locks include yanked and unmaintained crates — Low maintenance risk

**Confirmed by `cargo-audit`; no RustSec vulnerabilities were reported.** `pin-project-lite` is locked to yanked versions `0.2.17` in the Coenx and learning retrieval trees and `0.2.18` in the voice tree. The retrieval lock also contains unmaintained `paste@1.0.15` (RUSTSEC-2024-0436). Yanked versions already present in a lockfile can still build; these warnings indicate dependency maintenance work, not known vulnerable code.

Evidence: [Rust audit outputs and lockfile mapping](records.md#rust-dependency-audit).

### F-48 — Voice's default Python worker environment is ignored and not reproducibly provisioned — Medium packaging gap [RUNTIME PYTHON PATH REMOVED 2026-12-07]

**Confirmed source/configuration gap.** The gateway defaults `VOICE_PYTHON` to `packages/voice/.venv/bin/python`, but `.venv` is gitignored and the repository has no checked-in voice `requirements.txt`, Python lockfile, or setup script that creates this environment. The README says workers require a supplied Python environment and dependencies but does not provision them. A fresh checkout therefore cannot rely on the default interpreter path; operators must separately create/install the environment and fetch models, or configure `VOICE_PYTHON`. Native backend mode still launches the Python Faster-Whisper refinement worker (F-38), so building the Rust sidecar does not remove this requirement.

Evidence: [default interpreter and worker launcher](packages/voice/src/server.ts#L40-L43), [Python subprocess start](packages/voice/src/server.ts#L80-L98), [worker environment setup note](packages/voice/README.md#L16-L22), [voice Python files tracked without a dependency manifest](packages/voice/package.json#L1-L20), [Faster-Whisper dispatch](packages/voice/src/server.ts#L214-L223).

### F-49 — Repository documents Bun 1.3.14 while its package manager pin is Bun 1.4.5 — Low toolchain reproducibility gap [DOCUMENTATION UPDATED 2026-12-07]

**Confirmed documentation/configuration mismatch.** The root `package.json` declares `"packageManager": "bun@1.4.5"`, while the root README, PROJECT_GUIDE, and AGENTS guide say Bun 1.3.14 is the pin. The audit VM and local shell used Bun 1.4.5, following the manifest. Contributors and CI setups following the docs may install or run a different Bun version than the repository declares.

Evidence: [package-manager pin](package.json#L1-L8), [README runtime claim](README.md#L28-L34), [Project Guide runtime claim](PROJECT_GUIDE.md#L31-L39), [AGENTS stack claim](AGENTS.md#L46-L53).

### F-50 — Go MCP module retains three vulnerable module versions with no affected calls detected — Low, latent dependency risk

**Confirmed by source-aware `govulncheck`; no vulnerable symbols were reached in the tested packages.** `packages/mcp/built-in/diveeoi-mcp` requires `github.com/mark3labs/mcp-go@v0.55.1` and `golang.org/x/text@v0.14.0`. `govulncheck -show verbose ./...` reported GO-2026-6911 in mcp-go's client HTTP/SSE redirect/OAuth transport and GO-2026-6629/GO-2026-5970 in `x/text` PRECIS and normalization helpers. It reported zero vulnerabilities in code, zero vulnerable imported packages, and three vulnerabilities only in required modules that the code does not appear to call. The current module implements an MCP server; preserve the source-aware reachability distinction, but update the module versions before adding affected client/normalization paths.

Evidence: [Go module pins](packages/mcp/built-in/diveeoi-mcp/go.mod#L1-L17), [source-aware scan details](records.md#go-tests-and-vulnerability-scan), [MCP transport advisory](https://pkg.go.dev/vuln/GO-2026-6911), [PRECIS panic advisory](https://pkg.go.dev/vuln/GO-2026-6629), [normalization loop advisory](https://pkg.go.dev/vuln/GO-2026-5970).

### F-51 — Dynamic provider package installation uses vulnerable `tar` without an archive-size bound — High, conditional supply-chain denial of service [TAR DEPENDENCY UPDATED; RESOURCE-CAP REVIEW OPEN 2026-12-07]

**Confirmed package version and code path; requires installing a malicious or compromised provider package.** The production dependency tree resolves `tar@7.5.17` through `@npmcli/arborist`. When a provider's `model.api.npm` value is not in the bundled loader map, the server calls `Npm.add`, which reifies a package using Arborist and then imports its entry point. The upstream GHSA-23hp-3jrh-7fpw advisory affects this tar version and describes a decompression/parse denial of service because extraction has no hard upper bound on total decompressed bytes or entry count. `ignoreScripts: true` prevents lifecycle scripts but does not bound archive parsing/extraction. An attacker must be able to get a malicious non-bundled provider package installed/selected, so this is a high conditional risk rather than unauthenticated remote code execution.

Evidence: [Arborist install and script policy](packages/db/src/npm.ts#L80-L101), [provider calls Npm.add](packages/server/src/provider/provider.ts#L2024-L2030), [tar advisory](https://github.com/advisories/GHSA-23hp-3jrh-7fpw).

### F-52 — Training Python requirements are unpinned and have no lock or hashes — Low reproducibility and supply-chain control gap

**Confirmed source configuration; the current documented pip resolution audited clean.** The training requirements use open lower bounds (`torch>=2.3`, `transformers>=4.44`, and similar), with no upper bounds, hashes, or checked-in lockfile. The training README installs the file directly with `pip install -r requirements.txt`. A clean Python 3.13 dry-run on the documented CPU-index path resolved 46 packages, and `pip-audit` found no known vulnerabilities in that exact set at audit time. Future installs can silently pick different major/minor versions and dependency trees, so the clean result is not reproducible from the repository alone.

Evidence: [open-ended requirement ranges](packages/learning/training/requirements.txt#L1-L11), [install instructions](packages/learning/training/README.md#L26-L30), [resolved dependency audit record](records.md#python-dependency-audit-attempt).

### F-53 — The CPU PyTorch extra index can make uv resolve vulnerable training dependencies — Medium, conditional on using uv for training setup

**Reproduced in the Colab VM for uv; the project's documented pip install path resolved clean.** With the CPU PyTorch `--extra-index-url`, `uv pip compile` selected `httpx2==2.3.0`, `httpcore2==2.3.0`, `idna==3.4`, and `setuptools==78.1.0`; `pip-audit` reported 13 advisory records representing nine distinct IDs across those four packages. They cover SOCKS WebSocket TLS, HTTP message framing, multipart header injection, compressed-response memory amplification, IDNA input exhaustion, and setuptools archive/build path handling. Fixed releases are httpcore2 2.10.0, httpx2 2.12.0, idna 3.15, and setuptools 84.1.0 or later; the raw ID inventory and per-advisory fixes are listed in [records.md](records.md#python-dependency-audit-attempt). The same requirements resolved through the documented pip command to patched versions and had zero known advisories. uv documents that its default `first-index` strategy gives extra indexes priority and limits a package to the first index containing it. This exposure applies if operators use uv with the broad CPU extra index; the repository's training README currently uses pip, and this does not affect the app runtime because the training package is not imported by the app.

Evidence: [CPU extra-index guidance](packages/learning/training/requirements.txt#L1-L4), [pip-based training setup](packages/learning/training/README.md#L26-L30), [uv index priority rules](https://docs.astral.sh/uv/configuration/indexes/), [httpx2 decompression advisory](https://github.com/advisories/GHSA-8xx6-hgc6-gc2m), [httpcore2 SOCKS TLS advisory](https://github.com/advisories/GHSA-7mj9-2mp8-4m2p), [IDNA advisory](https://github.com/advisories/GHSA-65pc-fj4g-8rjx), [full resolver comparison and audit output](records.md#python-dependency-audit-attempt).

### F-54 — Coenx native strict clippy gate fails on `apply_vignette` argument count — Low lint/build-quality issue

**Reproduced in the Colab clone with `cargo clippy --offline --locked -- -D warnings`.** Clippy exits 101 because `apply_vignette` at `effect.rs:730` takes eight arguments and trips `clippy::too_many_arguments` (limit seven). The native tests still pass (16/16), and this lint alone does not demonstrate a runtime defect; the strict clippy gate requested by the package guidance is not currently green.

Evidence: [Coenx effect implementation](packages/coenx-video/native/coenx-video-native/src/render/effect.rs#L730-L739), [test and clippy results](records.md#native-rust-tests-and-clippy).

### F-55 — Voice native Rust crate has no tests — Low verification gap

**Confirmed by the Rust test runner in Colab.** After supplying the crate's documented Vosk link library, `cargo test --locked` builds and exits 0 but reports `running 0 tests`. The STT, TTS, audio conversion, ONNX runtime discovery, and NDJSON protocol code in this sidecar therefore have no Rust unit-test coverage in this crate; successful compilation is not evidence those behaviors work.

Evidence: [Voice native source modules](packages/learning/native/voice/src/main.rs), [STT implementation](packages/learning/native/voice/src/stt.rs), [TTS implementation](packages/learning/native/voice/src/tts.rs), [zero-test result and build setup](records.md#native-rust-tests-and-clippy).

### F-56 — Voice native strict clippy gate fails on 11 diagnostics — Low lint/build-quality issue

**Reproduced in Colab with the crate's native library present.** `cargo clippy --locked -- -D warnings` exits 101. The 11 diagnostics cover a redundant `serde_json` import; four unused functions/methods; two hand-written ceiling divisions; a manual clamp; a clone used to build a one-item slice; a redundant closure; and use of `chunks_exact` with a constant size. Cargo also reports `rustfft` as an unused manifest dependency. These warnings do not prove runtime defects, but the strict Rust lint gate is not green.

Evidence: [redundant import](packages/learning/native/voice/src/tts_helper.rs#L11-L13), [TTS helper lint locations](packages/learning/native/voice/src/tts_helper.rs#L259-L313), [unused batch/clone location](packages/learning/native/voice/src/tts_helper.rs#L700-L722), [redundant closure](packages/learning/native/voice/src/main.rs#L85-L85), [constant-sized chunking](packages/learning/native/voice/src/main.rs#L209-L209), [strict clippy output](records.md#native-rust-tests-and-clippy).

### F-57 — Retrieval native strict clippy gate fails on a nested `if let` — Low lint/build-quality issue

**Reproduced in Colab with `cargo clippy --offline --locked -- -D warnings`.** Clippy exits 101 on `clippy::collapsible_if` in executable-path discovery in `find_dylib_uncached`. Retrieval tests pass (17/17); this is a style lint under the strict warning policy, not a demonstrated runtime defect.

Evidence: [nested executable-path lookup](packages/learning/native/retrieval/src/embed.rs#L57-L62), [test and clippy results](records.md#native-rust-tests-and-clippy).

## Documented unsupported capabilities

Coenx capabilities also document unsupported features such as conic gradients and some interactive SVG video behavior. These are treated as declared capability limits, not bugs, unless the public API or UI advertises them as supported. Do not claim unsupported compositing, shaders, motion blur, or alpha overlays without evidence.

## Current coverage boundary

This is a rolling report. It includes source findings already established for auth/routing, prompt and file handling, Voice, Targeted Learning, Coenx Video, OAuth, tasks, adaptive I/O, filesystem mutation, and shell behavior. Additional packages and route families remain under review; findings will be added as checks expose them.
