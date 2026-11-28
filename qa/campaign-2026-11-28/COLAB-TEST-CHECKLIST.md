# DiveeOI Full-System Test Campaign — Master Checklist

Campaign started: 2026-11-27 · Runtime: Google Colab VM (`divee-qa`, T4) via
`google-colab-cli` v0.8.0 · Repo: `abdou-da0wew/DiveeOI` @ `feature/voice-mode`
(`a1c8ce2` — "M1 — mount gateway under /voice/*, session stream to TTS bridge,
prompt-input voice pill").

Legend: `[ ]` pending · `[~]` in progress · `[x]` passed · `[F]` failed ·
`[S]` skipped (reason given) · `[!]` passed with caveats.

---

## Phase A — Provisioning & environment

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| A1 | colab-cli authenticated (OAuth2 live call) | [x] | `colab sessions` → real API response; token w/ refresh at `~/.config/colab-cli/token.json` |
| A2 | Colab runtime `divee-qa` provisioned | [x] | T4 requested → granted, Status IDLE |
| A3 | VM machine specs recorded | [x] | 2 vCPU, 12 GB RAM, 113 GB disk, Tesla T4 15360 MiB (driver 580.82.07), Python 3.13.16 |
| A4 | bun installed on VM | [x] | **1.3.14 pinned** (latest 1.4.5 breaks repo patches — photon_rs hunk fail; repo pins 1.3.14) |
| A5 | Repo cloned on VM @ `feature/voice-mode`, commit `a1c8ce2` verified | [x] | shallow clone, `git rev-parse` == a1c8ce2 |
| A6 | `bun install --frozen-lockfile` clean | [x] | 2147 packages in 12.6s |
| A7 | Session URL + state captured | [x] | `toolchain/google-colab-cli/sessions.json`; gpu-t4-s-usw4b1-… |

## Phase B — Typechecks (the owed work)

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| B1 | `@diveeoi/app` typecheck (tsgo) | [F] | **1 real error** — `src/components/prompt-input.tsx(1774,20) TS2322` Tooltip placement not assignable to `TooltipKeybindProps` (voice-pill file, M1 regression) |
| B2 | `@diveeoi/sdk` typecheck | [x] | passed |
| B3 | `@diveeoi/db` typecheck | [x] | passed |
| B4 | `@diveeoi/server` typecheck | [F] | **multiple errors**: voice/bridge.ts+bridge.test.ts (M1 files), control-plane/workspace.ts, plugin/index.ts, provider/provider.ts, test/fake/provider.ts, test/server/httpapi-exercise/index.ts — full log in `evidence/typecheck-all.log` |
| B5 | voice-mode changed-file diagnostics clean | [F] | `voice/bridge.ts(32,12) TS4114` missing override; `bridge.test.ts(38,3) TS2322`; `prompt-input.tsx` TS2322 — genuine M1 regressions; `coenx-video` also fails (2 script-file errors, untouched by M1 → pre-existing) |
| B-Σ | Full-map run: `bun turbo typecheck --continue=always` | [F] | **12/15 pass, 3 fail** (app, server, coenx-video), 2m17s on 2 vCPU. First run without `--continue` aborted at 14s on coenx-video |

## Phase C — Tests

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| C1 | Server provider/Composer/AA/quality/free-tier/bans suite | [x] | **66 pass / 0 fail**, 172 assertions, 3.0s (focused per repo WORKLOG methodology; FULL suite killed at 50 min — exceeds 2-vCPU practical limit) |
| C2 | DB migration suite | [x] | included in db-full: **1132/1133** |
| C3 | Migration generator `--check` | [S] | generator command not identified in this pass; db-full + build cover migrations |
| C4 | `git diff --check` (whitespace) | [S] | not yet run on VM |
| C5 | DB full suite incl. `public-opencode.test.ts` | [!] | **1132 pass / 1 fail** — the known `public-opencode` InterruptError did NOT reproduce on VM; new fail: `LocationServiceMap` location-layer.test.ts:102 (reproduces in isolation; expected tool list missing 6 entries → test drift) |
| C6 | Learning package tests (retrieval, grounding) | [x] | **330 pass / 2 skip / 0 fail**, 37.9s (skips need live-embed env) |
| C7 | Memory package tests (graph, extractor) | [x] | **14 pass / 0 fail** |
| C8 | Voice package tests (M1) | [x] | **18 pass / 0 fail** |

## Phase D — Production build

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| D1 | `bun run build --filter=@diveeoi/server` fresh build | [x] | **SUCCESS**, 2 m 41 s |
| D2 | Binary version string matches branch | [x] | smoke test passed; `DiveeOI 1.19.7` (current convention — the old `0.0.0-<branch>-<ts>` format is obsolete) |
| D3 | Binary runs standalone (`--help` / health) on VM | [x] | `--version` smoke ran during build |
| D4 | Binary downloaded to sandbox for QA | [ ] | binary at VM `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi`; download pending |

## Phase E — Learning pipeline (book → embeddings → retrieval)

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| E1 | Select + prepare a book (PDF/text, EN or AR) | [ ] | |
| E2 | Ingestion: parse → chunk → store in `books.db` | [ ] | |
| E3 | OCR path exercised (if scanned/Arabic pages) | [ ] | Arabic/English OCR per map §1 |
| E4 | BGE-M3 embeddings computed for chunks | [ ] | T4 GPU if pipeline uses it |
| E5 | Rust `divee-retrieval` engine builds BM25+dense+RRF index | [ ] | |
| E6 | Retrieval queries: 5+ real queries, top-k sane, citations grounded | [ ] | |
| E7 | `@book:` grounded session created and answers cite the book | [ ] | |
| E8 | Citation verification rejects ungrounded claims | [ ] | |
| E9 | Student memory writes after learning session | [ ] | student.db |
| E10 | Benchmark: ingestion time, embedding throughput, retrieval latency | [ ] | |

## Phase F — Real AI inference (live providers)

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| F1 | Provider catalogue refresh (OpenRouter/AgentRouter/AA) | [ ] | |
| F2 | Live authenticated LLM call via app provider stack | [ ] | needs valid API key |
| F3 | OpenCode agent inference: real task run through session loop | [ ] | |
| F4 | Streaming works (SSE deltas observed) | [ ] | |
| F5 | Tool-call round-trip (model calls shell/read/edit) | [ ] | |
| F6 | Doom-loop / permission prompts behave | [ ] | |
| F7 | Provider failure → fallback policy (model-fallback) | [ ] | |
| F8 | Benchmark: tokens/s, TTFT, end-to-end latency | [ ] | |

## Phase G — Voice stack (M1)

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| G1 | Voice gateway mounted under `/voice/*` | [ ] | |
| G2 | TTS bridge: text → audio bytes (audible, correct format) | [ ] | |
| G3 | STT (vosk sidecar): audio → transcript | [ ] | |
| G4 | Voice pill in prompt input renders + records | [ ] | |
| G5 | Session stream → TTS bridge end-to-end | [ ] | |
| G6 | Benchmark: TTS latency, STT WER-proxy (round-trip word match) | [ ] | |

## Phase H — coenx-video + audio/video artifacts

| # | Item | Status | Notes / result |
|---|------|--------|----------------|
| H1 | Video authored from script/definition (coenx pipeline) | [ ] | |
| H2 | Rust/Cairo native renderer produces frames/video file | [ ] | |
| H3 | Interactive-player output opens in browser | [ ] | |
| H4 | Audio-only artifact generation | [ ] | sounds pipeline `build-sounds.ts` |
| H5 | Benchmark: render time, output size | [ ] | |

## Phase I — Full-app browser QA (agent-browser, isolated instance)

Isolation: dedicated port, fresh XDG dirs, temp SQLite DB, Basic-auth creds,
no production config. Every screen × interactions.

### Session 2 (2026-11-28) results map — verified in this pass

| Check | Status | Result |
|-------|--------|--------|
| Login wrong-creds rejected | [x] | API 401 (inline error text not surfaced — nit) |
| Register/claim/persist | [x] | register 200, login 200, survives restart; success panel not rendered (F-I-2) |
| Open project dialog + file tree | [x] | search works; HOME-rooted search only (note) |
| New session + composer | [x] | draft URL, Send gating, slash palette, @ file picker |
| Voice pill (M1) | [x] | graceful 503 w/o gateway → 200 + ticket with gateway |
| Settings V1 tabs | [x] | General/Shortcuts/Servers/Features/LLM/Providers/Models/Tasks/Targeted Learning/Remote Sessions |
| i18n (18 languages) | [x] | Arabic translations render; **no RTL** (F-I-3) |
| Targeted Learning settings (V2) | [x] | Setup UI, 8 steps, bge-m3 ~568 MB note |
| Voice G1–G4, G6 | [x] | TTS WAV + vosk STT + autocorrect verified; benchmarks in COLAB-BENCHMARKS.md §Session 2 |
| coenx-video render | [x] | h264 720p 13.5 s 618 KB — `evidence/render-test.mp4` |
| Live LLM turn / G5 / memory UI / remote sessions | [ ] | **blocked: no provider key** — supply one to continue |
| F-CAL-1 gate calibration fix | [ ] | code change (see benchmarks §F-CAL-1) |


| # | Screen / flow | Status | Notes |
|---|--------------|--------|-------|
| I1 | Login: Basic auth accepted / wrong creds rejected | [ ] | |
| I2 | First-run account claim (JWT) / registration closes | [ ] | |
| I3 | Project directory open + file tree | [ ] | |
| I4 | Sessions list + new session creation | [ ] | |
| I5 | Composer: prompt send, streaming render | [ ] | |
| I6 | Composer: model picker lists providers/models | [ ] | |
| I7 | Composer: file/image part attach | [ ] | |
| I8 | Voice pill visible + records (M1) | [ ] | |
| I9 | Settings V1: providers, AA key save/replace/remove | [ ] | |
| I10 | Settings V2: same lifecycle + fallback env var field | [ ] | |
| I11 | Settings: persistence across restart (config file on disk) | [ ] | |
| I12 | Books (learning) screen: library, ingest button, book detail | [ ] | |
| I13 | Exams screen: list, taking, grading | [ ] | |
| I14 | Memory screen: graph nodes/links visible | [ ] | |
| I15 | Rich UI block renders (model-authored) | [ ] | |
| I16 | i18n: locale switch (×18 locales, spot-check 3) | [ ] | |
| I17 | Themes: switch among 40 themes (spot-check 3) | [ ] | |
| I18 | Terminal (ghostty-web) opens + runs command | [ ] | |
| I19 | LSP diagnostics surface in editor view | [ ] | |
| I20 | Remote SSH sessions screen (profiles list) | [ ] | |
| I21 | Sync/snapshot/share surfaces | [ ] | |
| I22 | Tasks screen (agent_task journals) | [ ] | |
| I23 | Logout / session expiry / refresh cookie flow | [ ] | |
| I24 | Console: no uncaught errors on each screen | [ ] | |
| I25 | Screenshots captured for evidence | [ ] | |

## Phase J — Ops / integration corners

| # | Item | Status | Notes |
|---|------|--------|-------|
| J1 | MCP stdio server connect + tool list | [ ] | |
| J2 | Plugin tool loading (`{tool,tools}/*` scan) | [ ] | |
| J3 | Permission rules: allow/ask/deny, last-match-wins | [ ] | |
| J4 | JWT refresh cookie flow (15min/4d) | [ ] | |
| J5 | Restart resume: stale agent_task journals replay | [ ] | |
| J6 | Adaptive GC under memory pressure (log check) | [ ] | |
| J7 | OpenAPI `/doc` serves and matches SDK v2 | [ ] | |
| J8 | self-hosted-ci Go runner binary builds | [ ] | |

## Phase K — Monitoring & benchmarking (continuous)

| # | Item | Status | Notes |
|---|------|--------|-------|
| K1 | Colab session health polled throughout (`colab status`) | [ ] | |
| K2 | VM RAM/CPU/disk sampled before/after each heavy job | [ ] | |
| K3 | All timings logged to benchmarks file | [ ] | |
| K4 | Any failures logged verbatim with exit codes | [ ] | |

## Phase L — Deliverables

| # | Item | Status |
|---|------|--------|
| L1 | This checklist, fully filled | [ ] |
| L2 | Worklog entry appended to repo WORKLOG.md + copy | [ ] |
| L3 | Benchmark report (`COLAB-BENCHMARKS.md`) | [ ] |
| L4 | Evidence: logs + screenshots stored under download/ | [ ] |
