# DiveeOI — Project Map

> Deep-understanding document originally produced 2026-11-22 from source HEAD `c0951df` (`dev`); current feature-status supplement: 2026-12-04, HEAD `0864839` on `feature/tl-coenx-binary`.
> Companion file: [`TODO.md`](../TODO.md) holds the consolidated pending-work list.
> This file explains **what every part of the repo is and how it works**. Where possible, claims carry the
> file path that proves them. Authoritative in-repo sources this map summarizes: `README.md`,
> `PROJECT_GUIDE.md`, `DIVEEOI_BRIEF.md`, `AGENTS.md`, `CONTEXT.md`, `DECISIONS.md`, `docs/*`, and per-package
> `README`/`AGENTS` files.

---

## 1. Identity

**DiveeOI is a self-hosted AI development workspace** — a browser UI + one server process; you point it at project
directories and AI agents read/write files, run shell commands, use MCP tools, and stream results back. It is a
**fork of OpenCode** (SST) with the TUI/CLI removed (`AGENTS.md`: "extracts only the web UI and server components";
fork port log in `plans/MigrateBranding/CHANGES_TO_PORT.md`). Upstream DNA survives as `OPENCODE_*` env fallbacks,
`opencode.db` defaults, and `@opencode/*` service tags.

On top of the OpenCode core, DiveeOI adds its own product surface: **JWT accounts + Basic auth**, a persistent
**Memory knowledge graph**, **Targeted Learning** (book-grounded RAG tutoring with Arabic/English OCR, grounded
`@book:` sessions, citation verification, separate student memory), **Retrieval V2** (a Rust BM25+dense+RRF engine
with a distilled student query encoder), **Remote SSH Sessions** (outbound profiles + inbound REPL), **Rich UI**
(model-authored declarative UI), **Exams** (encrypted answer keys, grading flow), and the **coenx-video**
code-authored video/interactive-lesson engine.

Design stance (`DIVEEOI_BRIEF.md`): everything stays local and inspectable — schema, config, logs, DB files.
Single-node app; non-goals are multi-tenant hosting, cloud sync, chat SaaS.

## 2. Stack

| Layer | Technology |
|---|---|
| Language / runtime | TypeScript 5.8 strict, **Bun 1.3.14** primary (Node ≥22 secondary) |
| Monorepo | Bun workspaces + Turborepo 2.8; `tsgo` (`@typescript/native-preview`) for typecheck |
| Server | Effect-TS **4.0.0-beta.74** (HttpApi/HttpRouter, Layers, `Effect.fn` beta APIs) |
| Frontend | SolidJS 1.9 + `@solidjs/router`, Vite 7, Tailwind 4, Kobalte, TanStack solid-query/solid-virtual |
| Data | SQLite via Drizzle ORM 1.0-rc2 through a custom `@diveeoi/effect-drizzle-sqlite` bridge; separate `books.db` / `student.db` for learning |
| LLM | Vercel AI SDK 6 (default runtime) + `@diveeoi/llm` schema-first native runtime (opt-in) |
| Native | Rust: `divee-retrieval` (learning) + `coenx-video-native` (Cairo/Pango renderer) — JSONL sidecars, not napi |
| Misc | Go (self-hosted CI runner), Python (student-encoder training toolkit), pdf.js, ghostty-web terminal, tree-sitter (shell permission scanning) |

Root `package.json` declares: `"description": "AI-powered development web app - fork of OpenCode"`, 10
`patchedDependencies` (Bun patches for solid-js, effect beta, MCP SDK, AI-SDK providers, virtualizers…).

## 3. Repository layout

```text
DiveeOI/
├── packages/            19 workspace packages (§4)
├── docs/                operator/contributor/architecture/QA docs + audit + plans + handoffs
├── plans/               historical implementation plans (branding migration, optimization, memory)
├── skills/              hyperframes-* agent skill packs (NOT wired into the app; external ecosystem content)
├── .agents/skills/      19 coenx-video project skills — IS wired (server Skill service scans .agents/skills/**)
├── tools/self-hosted-ci Go CI runner (poll-based, hardened Docker exec)
├── scripts/             build orchestrator, brand PDF generators, rag-e2e, tl-live-check
├── tests/fixtures/      sample apps used as fixtures (no root test runner on purpose — bunfig.toml tripwire)
├── brand/, packages/identity/   logo/favicon assets (Mark 02 "Frame + Cursor")
├── .draft-10.md         the unbuilt autonomous-agent program roadmap (drafts 01–09 archived 2026-11-22 → docs/plans/archive/)
├── CONTEXT.md           current engineering hand-off (2026-11-20)
├── WORKLOG.md           chronological work journal (newest last)
├── DECISIONS.md         durable technical decisions (TL, SSH, video, UI)
└── TODO.md              consolidated pending-work list (generated 2026-11-22)
```

## 4. Packages

| Package | Role in one line |
|---|---|
| `@diveeoi/server` | The only stateful service: HTTP bootstrap, ~55 Effect layers, session loop, tools, MCP, permissions, plugins, SSH |
| `@diveoi/db` (sic: `@diveeoi/db`) | Persistence + provider glue + session engine + canonical tool implementations + LayerNode graph |
| `@diveeoi/api` | Typed v2 HTTP contract: 21 HttpApi groups + auth handlers + JWT middleware |
| `@diveeoi/app` | SolidJS SPA (sessions, composer, exams, books, settings, i18n ×18 locales) |
| `@diveeoi/ui` | Shared component library: Kobalte primitives, v2 redesign peers, 40 themes, pierre virtualized viewer |
| `@diveeoi/llm` | Schema-first LLM client: Route = {protocol, endpoint, auth, framing}; provider facades |
| `@diveeoi/sdk` | Client SDK: v1 hand-written + v2 generated from live OpenAPI via hey-api |
| `@diveeoi/learning` | Targeted Learning: ingestion/OCR/chunking/BGE-M3 embeddings/hybrid retrieval/grounding/student memory + Rust engine + training toolkit |
| `@diveeoi/memory` | Persistent knowledge graph (nodes/links, FTS index, graph scorer, LLM extractor, consolidation) |
| `@diveeoi/coenx-video` | Deterministic video authoring + rendering engine (TS) with Rust/Cairo native renderer and interactive-player output |
| `@diveeoi/plugin` | Plugin SDK (ToolDefinition + hook namespaces) |
| `@diveeoi/profiler` | In-process call-tree profiler → JSONL (`DIVEEOI_PROFILER=1`) |
| `@diveeoi/http-recorder` | Test-only VCR: ordered HTTP/WS cassettes with redaction (`RECORD=true`) |
| `@diveeoi/effect-drizzle-sqlite` | Effect ↔ Drizzle SQLite bridge (savepoints, yieldable builders) |
| `@diveeoi/effect-sqlite-node` | Node `node:sqlite` SqlClient (secondary runtime path) |
| `@diveeoi/script` | Internal build/migration helpers (devDependency only) |
| `@diveeoi/identity` | Brand assets only — **not** auth |
| `packages/mcp` | Not a package: Go MCP server source (read-only opencode.db reader), binaries removed from VCS 2026-11-22 — build locally with `go build` |

### 4.1 `packages/server` — the core

- **Entry** `src/main.ts`: waits for parent exit (in-process restart), optional profiler import, CLI dispatch,
  then `Server.listen({port 4097})`; forks DevMonitor, Composer-ban restore, task boot-resume (replays stale
  `agent_task` journals), inbound SSH listener, and an adaptive GC loop (`Bun.gc` incremental/emergency driven by
  host memory).
- **Route assembly** `src/server/routes/instance/httpapi/server.ts`: merges v1 instance groups (global/event/pty/
  instance) + **v2 `Api` from `@diveeoi/api`** (21 groups) + `/doc` OpenAPI + theme + memory-extract + remote-probe
  + UI catch-all; middleware: error, compression, CORS, `MoveSession`, `JwtAuth`, `AdaptiveResource`,
  Observability. DI = `LayerNode.buildLayer(app)` (memo + cycle detection over ~55 nodes; the `provideMerge`
  seam exposes Memory/ToolRegistry outside the group — documented in `DIVEEOI_BRIEF.md` §7).
- **Session loop** `src/session/prompt.ts` (~2.4k lines): `createUserMessage` (materializes file/MCP/image parts) →
  token window → `runLoop` { status busy → filter compacted → stream via `SessionProcessor` → dispatch tool-calls →
  compaction → todo-completion gate with ≤3 nudges → exit on finish }. `processor.ts` handles events, enforces
  **doom-loop detection** (3 identical tool inputs → `permission.ask("doom_loop")`), dual-writes v1 rows + v2
  events, retries with provider policy. Supporting: `llm.ts` (AI-SDK default / native opt-in via CircuitBreaker),
  `compaction.ts`, `model-fallback.ts`, `watchdog.ts` (logs stalls; cannot interrupt yet), `book-mentions.ts`,
  `skill-mentions.ts`.
- **Tools** `src/tool/registry.ts`: built-ins (shell, read, glob, grep, edit, write, task, webfetch, todo,
  websearch, db-export, question, rich-ui, tasks/*, memory/* ×10, learning book tools, coenx capability/validate),
  lazy (skill, apply_patch, lsp, plan), custom via `Glob.scanSync("{tool,tools}/*.{js,ts}")` + plugin tools; shell
  commands are tree-sitter parsed (bash+powershell) for permission scanning (`src/tool/shell.ts`).
- **Permissions** `src/permission/index.ts`: rules `{permission, pattern, action}` — **last matching wildcard wins**,
  default `ask`; `ask()` = Deferred + `permission.asked` event; `reply` supports `once`/`always` (persists rule,
  wakes peers)/`reject` (optionally carries user feedback as `CorrectedError`).
- **Auth** (with `packages/api`): Basic (`DIVEEOI_SERVER_USERNAME/PASSWORD`, non-prod default `DIVEEOI/divee`) +
  JWT accounts (`jose` HS256; access 15 min, refresh 4 d as HttpOnly cookie `diveeoi_refresh`; server-session
  cookie carries `credential_version` HMAC so password changes invalidate it). Registration closes after the first
  account unless `DIVEEOI_AUTH_ALLOW_REGISTRATION`; first admin claimed atomically via
  `packages/db/src/auth-user/user.ts`.
- **MCP** `src/mcp/index.ts` (969 lines): stdio + StreamableHTTP→SSE fallback, OAuth provider + callback,
  tool-list-changed watch.
- **Remote sessions**: `src/ssh-client/` (outbound: OpenSSH discovery, strict known_hosts verification,
  AES-256-GCM-encrypted server-owned profiles, SFTP fs) + `src/ssh/` (inbound REPL listener).
- Also: `src/agent/` (build/plan/general/explore/research/subthinker/code-reviewer/compaction/title/summary),
  `src/task/` (persisted autonomous tasks), `src/acp/` (Agent Client Protocol), `src/exam/`, `src/skill/`,
  `src/worktree/`, `src/snapshot/`, `src/plugin/` (loader + 9 auth plugins: codex, github-copilot, gitlab, poe,
  cloudflare, azure, digitalocean, xai, snowflake-cortex), `src/provider/composer.ts` + `free-tier.ts`
  (**DiveeComposer**: display-only free router that selects a concrete eligible provider/model per turn; strict
  free-only guarantee — see `COMPOSER_INCIDENT_HANDOFF.md`).

### 4.2 `packages/db`

The lower half of the core. Runtime seams via package `imports`: `#sqlite` (bun ↔ node), `#pty`, `#fff` (walker).
Database open sets WAL/NORMAL/busy_timeout/adaptive cache pragmas (`src/database/database.ts`); migration engine
runs a generated bootstrap (`schema.gen.ts`, 454 lines of DDL) for empty DBs and 51 incremental TS migrations
otherwise. **Main tables**: `project`, `project_directory`, `workspace`, `session`, `session_message`,
`message`/`part` (v1), `session_input` (event-sourced inbox), `session_context_epoch`, `session_anchor(_ref)`,
`session_share`, `todo`, `reminder`, `agent_task`(+`_call`,`_event`), `user`, `auth_refresh_token`,
`verification_token`, `account(_state)`, `control_account`, `credential`, `permission`, `preference`,
`event_sequence`/`event` (event sourcing), `diveeoi_exam`/`diveeoi_exam_attempt` (**AES-GCM-encrypted answer
keys**), `data_migration`. Also hosts: v2 session store/projector/runner, canonical tool implementations,
`adaptive/` (four threshold-based resource profiles and 21 calculated targets; 90 s controller; selected consumers subscribe while others retain construction-time snapshots), `LayerNode`, ripgrep, vendored
GitHub-Copilot models, and the **coenx-video agent tools** (`src/tool/coenx-video.ts`) + 40 bundled skills under
`src/plugin/skill/bundled/` (20 × coenx-video*, charts/docx/pdf/xlsx/pptx, research-explorer, skill-creator,
ui-ux-pro-max…).

Current adaptive policy (source audit 2026-12-04): four tiers use thresholds 4,608 MB/60%, 3,584 MB/50%, and 768 MB/12%, with 90-second sampling, immediate demotion at the next sample, and one-tier recovery with hysteresis. The controller derives 21 targets. SQLite cache/mmap settings subscribe to updates, but the tool semaphore, PTY cache, existing I/O governor semaphores, active SSE streams, and existing WebSocket connections do not all resize when the profile changes. RSS/heap targets are soft budgets, not hard limits. See docs/optimization.md and docs/research/FEATURE_STATUS_2026-12-04.md.

### 4.3 `packages/llm`

Schema-first provider core (opt-in native runtime). Canonical Effect Schema model: branded IDs,
`GenerationOptions`, `Model{id, providerID, route}`, message parts, `LLMEvent` union (text/reasoning/tool/step/
finish + Usage). **Route = {protocol, endpoint, auth, framing}** — one protocol powers many providers
(`openai-chat` → OpenAI/DeepSeek/Together/Cerebras/…). Protocols: openai-chat, openai-responses,
anthropic-messages, gemini, bedrock-converse (+event-stream/auth/cache/media), openai-compatible-chat. Client
(`src/route/client.ts`) does request/generate/stream/generateObject over HTTP-SSE or WebSocket executors; hosted
tools flagged `providerExecuted`. Recorded fixture tests via `@diveeoi/http-recorder` (`RECORD=true`,
`RECORDED_PROVIDER=…`).

### 4.4 `packages/app` (frontend)

- Boot `src/entry.tsx` (Sentry, platform impl, legacy `?auth_token`) → `app.tsx` provider tree
  (`ServerProvider > GlobalProvider > ConnectionGate` → routes `/login`, `/register`, `/`, `/:dir/session/:id?`,
  `/new-session`) — gates: connection health (Effect loop) + `AccountGate`.
- **Sync engine** `src/context/`: one SSE stream per server (`server-sdk.tsx`: 16 ms coalescing, stale-delta drop,
  heartbeat, reconnect) → `server-sync.tsx`/`global-sync/*` (bootstrap queries; per-directory child stores LRU 30 /
  TTL 20 min; event-reducer applies SSE; optimistic merges; session prefetch/trim) → `sdk.tsx`/`sync.tsx` dir-scoped
  views. `auth.tsx` = JWT in memory + HttpOnly refresh cookie (12-min refresh scheduler).
- **Session UI**: `pages/session/timeline/` (model/projection/rows → `message-timeline.tsx`),
  `composer/` (state machine for permission/question/todo/revert/followup docks; submit pipeline in
  `components/prompt-input/submit.ts`: create session or queue follow-up → optimistic add → `session.promptAsync` →
  rollback on error), terminal panel (ghostty-web WASM over `/pty/:id` WS), file tabs, review tab.
- **Exam mode** (`exam-tabs.ts`, `exam-workspace.tsx`, `exam-side-tabs.tsx`): timeline `create_exam` tool parts open
  exam tabs; submission builds a report prompt that makes the model call **`grade_exam`** (server owns the private
  AES-encrypted key); `grade_exam`/`review_exam` parts apply grades; retries honor `grade.nextAttempt`.
- **Book PDF panel** (`book-pdf-panel.tsx`): pdf.js byte-range streaming from `/targeted-learning/books/raw`,
  chunk metadata, citation-chip → highlight-overlay matching, selection bubble (explain/memorize/ask) → composer.
- **Targeted Learning UI**: schema-driven settings form from `GET /targeted-learning/settings/schema` (per-field
  PATCH, presets), library manager (upload ≤190 MB, job pause/resume/cancel/retry, 2 s poll), memory manager
  (pin/delete), status badges.
- **Settings**: v1 dialog + v2 redesign mirror (toggle `settings.general.newLayoutDesigns`); providers/models/LLM/
  features/servers; `dialog-select-model-unpaid.tsx` enforces the free-only Composer catalogue guarantee.
- i18n: 18 locale dictionaries + narrow parity test. Desktop-shell extras: `wsl/` (WSL server management), updater,
  remote-session dialogs. Tests: ~80 bun unit files + Playwright smoke/regression/performance suites.

### 4.5 packages/learning — Targeted Learning

Pipeline: ingest PDF/DOCX/TXT, OCR scanned page images, Arabic normalization and hierarchical chunking; BGE-M3 teacher embeddings (1024-dimensional CLS + L2) are stored with passages in the separate books.db library. Retrieval combines SQLite FTS5/BM25 and dense cosine similarity through Reciprocal Rank Fusion; the Rust persistent NDJSON engine is preferred when installed and the TypeScript engine is the fallback. TypeScript owns query encoding, rewrite, relevance gate, parent expansion, session policy, and grounding. The optional distilled student query encoder must match the teacher's vector space and pass a promotion manifest before automatic selection; the inspected host did not have the expected promoted runtime directory, so auto mode falls back to BGE-M3.

The app/server integration includes library management, ingestion jobs, book-scoped sessions, PDF citation highlighting, student memory and book notes. Important current caveats: tool handlers accepting explicit book IDs must enforce the active session's book allow-list; book_search currently uses the teacher embed path rather than consistently honoring the selected query-encoder policy; grounding's post-answer verifier lacks quote spans and has a fail-open exception path. Effective defaults are minDenseScore 0.5, minFusedScore 0.1, and grounding.verify=flag. No labelled local corpus quality result (Recall@k, MRR, nDCG, or faithfulness) was verified in the 2026-12-04 audit. See docs/targeted-learning.md, packages/learning/RETRIEVAL_V2_PLAN.md, and docs/research/FEATURE_STATUS_2026-12-04.md.

### 4.6 packages/coenx-video — Coenx Video

One serializable, versioned VideoComposition is compiled from constrained CML/CSS/restricted JS-like authoring input and validated before use. It supports a standard MP4 pipeline (SVG/ImageMagick or the optional Rust/Cairo/Pango path plus FFmpeg) and a separate interactive project pipeline (.coenx4) with Canvas/SVG playback, controls, state/events, scene transitions, audio, live 2D physics, and projected 3D meshes. The app includes a session side-panel viewer and preview tabs; server tools cover capability discovery, validation, export/packing, lesson/audio creation, and media checking/verification where registered.

The current source audit found that the packaged-binary fallback output directory can differ from the session file endpoint's served directory; coenx_video_lesson currently follows generic CML pack behavior rather than an independent structured lesson builder with citation verification; and some described preview/reference tool names are not registered. A fresh 44-body physics microbenchmark measured a 0.0629 ms/step median across five samples, but this is simulation-only, not full-frame or MP4 export performance. Full export throughput, frame p50/p95, and end-to-end quality metrics are not yet measured. See docs/coenx-video.md, docs/plans/coenx-video-renderer-roadmap.md, and docs/research/FEATURE_STATUS_2026-12-04.md.

### 4.7 packages/voice — Voice Mode

Voice Mode spans the app, main-server bridge, packages/voice gateway, Python workers, and the Rust sidecar in packages/learning/native/voice. The current design uses Vosk for streaming partial STT, Faster-Whisper for final refinement, local Supertonic-3 TTS, sentence chunking, Arabic/English handling, draft-first input, manual Hear, and interruption/barge-in. The UI and main-server bridge attach speech to a session rather than silently submitting provisional text.

Fresh package unit tests passed 18 tests / 40 assertions on 2026-12-04, but these cover chunking/autocorrection, not ASR accuracy or full browser E2E. Dec 1 browser QA did not complete the voice WebSocket connection (VoiceGatewayUnavailable). The current source audit found process-global session mode/broadcasts, gateway-side ticket/auth gaps, incomplete ticket/session ownership binding, an open /voice/say path when the bridge token is unset, a compiled-server startup limitation, and UI settings that are not fully wired to runtime. No WER/CER, TTS MOS, or full microphone-to-audible-response benchmark is available. See packages/voice/README.md, docs/voice-mode/PLAN.md, and docs/research/FEATURE_STATUS_2026-12-04.md.

### 4.8 Skills system

Server `Skill` service (`packages/server/src/skill/index.ts`) scans `~/.claude/skills`, `~/.agents/skills`,
project `.agents/skills` + `.claude/skills`, config dirs, and configured `skills.paths`/`skills.urls` (URL pull
with path-traversal safety). The `skill` tool injects instructions into conversations; ACP lists them. Bundled
skills are materialized from `packages/db/src/plugin/skill/bundled/` (40). `.agents/skills/coenx-video*` (19
skills + font library) is the project-level half. Root `skills/hyperframes-*` (10 skills, 276 files) is an
**external-ecosystem skill library** for the `npx hyperframes` CLI — read by coding agents, not executed by
DiveeOI; nothing in `packages/` references it.

## 5. End-to-end flow (a real prompt)

1. **UI capture** — composer resolves attachments/mentions (`resolvePromptParts`); `@book:` mentions become book
   context (`book-mentions.ts`); exam/book citation chips dispatch `diveeoi:*` window events.
2. **HTTP** — POST `/session/:id/prompt(Async)` (v1) or `/api/session/...` (v2), JWT/Basic enforced.
3. **Persist** — user message + parts written to SQLite; title generated on a forked small-model fiber.
4. **Loop** — `runLoop` builds system + instructions (+ up to 8 memory nodes via `SessionMemoryIntegration`,
   extraction fork-detached so the first token never stalls), applies token window, streams from the provider
   (AI SDK default; native `@diveeoi/llm` opt-in).
5. **Tools** — tool-call events dispatched through `ToolRegistry` → permission gate → execute (shell is
   tree-sitter-scanned; remote sessions bind SFTP/exec contexts); outputs truncated/stream-limited; results loop
   back as tool results.
6. **Events** — everything publishes v1 parts + v2 `SessionEvent`s → SSE → frontend sync engine → timeline.
7. **Stop/recover** — exit on finish without pending tool parts; crash mid-stream recovers as `interrupted` tool
   errors (event-sourced); compaction on overflow; todo gate nudges ≤3 times.

## 6. Data boundaries

Three stores: (1) **core app DB** `opencode.db` (sessions, projects, accounts, exams, tasks, events); (2)
**`books.db`** (library + vectors, `DIVEEOI_TL_DATA_DIR`); (3) **`student.db`** (student memories/notes). Keeping
them separate is a documented decision (`DECISIONS.md` #3): chats survive book-file loss and vice versa — back up
all three. Remote profiles/keys are server-owned AES-256-GCM files under `~/.config/diveeoi` (back up the key file
with them).

## 7. Build / deploy / ops

- `bun scripts/build.ts` (variants `:nobin|:current|:all`, memory-adaptive) → server binary with the built web UI
  embedded; turbo orders app→sdk→server.
- **Dockerfile**: Debian bookworm-slim (glibc for onnxruntime), Bun 1.3.14, optional `model-seed` stage
  pre-downloading BGE-M3; `HEALTHCHECK` treats 401 as healthy (auth-on-by-default); ⚠ currently runs the dev
  script as CMD (TODO #8).
- **Config hierarchy** (`server/src/config/config.ts`): remote `.well-known/opencode` → global config →
  `diveeoi.jsonc` → explicit flag → per-worktree `.opencode` → env content → account org → managed/MDM → derived
  defaults. `updateGlobal` must use jsonc edits to preserve comments.
- **Adaptive resources** (`packages/db/src/adaptive`): profiles comfortable/balanced/constrained/critical across 13
  targets (GC interval, RSS, SQLite cache, tool concurrency, stream/SSE/WS limits…), re-evaluated every 90 s with
  30% interpolation; drives `main.ts` GC fiber and every formerly-unbounded queue.
- **Profiler** (`packages/profiler`): AsyncLocalStorage call-tree + gauges → `.divee/profiler.jsonl`.
- **CI**: `tools/self-hosted-ci` — Go daemon polling git remotes, repo-owned `.diveeoi/pipeline.yml` (learning
  tests → server/app typecheck → `build:nobin`), hardened Docker steps. No GitHub Actions.
- Dev: `bun run dev:both` (server :4097, Vite :3000 proxying ~30 API prefixes). Tests run **per package** —
  `bunfig.toml` sets a tripwire root so `bun test` cannot run from the repo root.

## 8. Testing landscape

- Per-package `bun test` with a shared `testEffect` runner; DB 1,047 / server 2,770 / app 429 tests recorded at
  the Nov 3 verification (stale for current HEAD).
- Recorded provider suites via `http-recorder` cassettes (db, llm, server, memory devDeps).
- Rust: `cargo test --offline` ×9 (retrieval) + renderer pixel tests; clippy `-D warnings`.
- Playwright: smoke (session timeline, remote sessions, attach), regression ×4, performance benchmarks (AGENTS.md
  mandates baseline capture before timeline changes).
- Scripts-as-tests: `scripts/rag-e2e.ts` (full RAG proof), `scripts/tl-live-check.ts` (live gate calibration).
- CI pipeline: `.diveeoi/pipeline.yml` via the Go runner.

## 9. History in one screen

2026-09 fork/rebrand + `.draft-01…10` architecture drafts → 2026-10 Optimization 1.0 (adaptive stack) →
2026-10-26/27 Targeted Learning built (167 tests) → 10-29 hardening → 10-30 Go CI → 10-31 comprehensive audit
(9 bug clusters, 14 stubbed systems) → 11-02/04 Composer incident + recovery + full verification (Nov 3 =
last full green matrix) → 11-03/04 Retrieval V2 (Rust `--serve` + student distillation) → 11-05/06 release
hand-offs, docs/PDF refresh → 11-09 live UI test (15 bugs; ingest `error:"null"` crisis) → 11-19/20 SSH Remote
Sessions + Rich UI Learning/platformer + exam validation, commits published to `origin/dev` → 11-21 coenx-video
native Rust/Cairo renderer + roadmap/handoff. `CHANGELOG.md` remains **Unreleased-only**.

## 10. Sharp edges every contributor must know

From `AGENTS.md`, `DIVEEOI_BRIEF.md` §15, `PROJECT_LESSONS.md`, `DECISIONS.md`:

- Read the root `.zcode-quality.md` before writing code (Effect v4-beta.74 shaping rules; `Effect.fn` etc.).
- TUI is removed on purpose; `@diveeoi/plugin/tui` is dead code.
- Self-reexport pattern (`export * as Foo from "./foo"`) + flat exports; no barrels, no namespaces.
- `as never` casts at `LayerNode.make` call sites are a known Effect-beta workaround, not sloppiness.
- `Layer.provide(Node)` is a type violation — always `LayerNode.buildLayer(node)`; `Layer.pipe(layerObject)`
  typechecks but throws at runtime.
- Per-package `AGENTS.md` files exist — read the one for the package you touch (`packages/learning/AGENTS.md`
  especially).
- `http-recorder` is test-only (restricted-import enforced); never in production code.
- A display-only Composer catalogue entry must **never** be routed to an LLM request.
- Remote SSH must keep strict known_hosts verification and POSIX shell quoting; never accept-all host keys.
- `DIVEEOI_*` env names are preferred over legacy `OPENCODE_*`.
- Tests run per package, never from the root (tripwire in `bunfig.toml`).
- Verification discipline: user-visible UI changes require manual browser QA with screenshot evidence recorded in
  `WORKLOG.md`/`docs/qa/`; never claim live-model/provider verification that was not actually run.

## Current feature evidence and readiness

The original package map remains useful for repository topology. For current Coenx Video, Targeted Learning, Voice Mode, and Adaptive Performance behavior, measurements, risks, and validation boundaries, use [`research/FEATURE_STATUS_2026-12-04.md`](research/FEATURE_STATUS_2026-12-04.md). In particular, the optional student query encoder is not evidence of a promoted runtime model being installed, and the adaptive target table is not an empirical performance benchmark.
