# DiveeOI Colab Test Campaign — Benchmarks & Monitoring

Runtime: Google Colab `divee-qa` — Session 1: Tesla T4 (2 vCPU, 12 GB RAM, 113 GB disk);
Session 2 (2026-11-28): CPU runtime (2 vCPU, 12 GB), Python 3.13, bun **1.3.14** (pinned),
commit `a1c8ce2` (`feature/voice-mode`). All timings measured on the VM.
Updated: 2026-11-28 16:0x UTC.

## Provisioning & setup

| Job | Result | Notes |
|-----|--------|-------|
| bun install (frozen lockfile) | **12.62 s**, 2147 packages | bun 1.4.5 FAILS the repo's patchedDependencies (photon_rs hunk #10) → 1.3.14 pinned per PROJECT_MAP |
| Repo shallow clone (depth 50) | ~7 s | github.com direct |
| VM bootstrap end-to-end | ~50 s | specs + bun + clone + deps |

## Typecheck (`bun turbo typecheck --continue=always`)

| Metric | Value |
|--------|-------|
| Total tasks | 15 |
| Passed | 12 |
| Failed | 3 (`@diveeoi/app`, `@diveeoi/server`, `@diveeoi/coenx-video`) |
| Elapsed (2 vCPU) | **2 m 17 s** |
| First-run abort (no --continue) | 13.7 s (aborted on coenx-video) |
| Error lines | 47 (app 1, server ~44, coenx-video 2) |

Key errors: `app/src/components/prompt-input.tsx(1774,20)` TS2322 (voice-pill file → **M1 regression**);
`server/src/voice/bridge.ts(32,12)` TS4114 + `bridge.test.ts(38,3)` TS2322 (**M1 files**);
pre-existing: `control-plane/workspace.ts`, `provider/provider.ts` (CustomDep.set),
`plugin/index.ts`, `test/server/httpapi-exercise/index.ts`, coenx-video scripts.
Full log: `evidence/typecheck-all.log`.

## Tests

| Suite | Result | Elapsed | Notes |
|-------|--------|---------|-------|
| server FULL | [killed] | 2983 s (50 min) | SIGTERM at 100% CPU — exceeds practical campaign time on 2 vCPU; focused suites used instead (repo's own WORKLOG methodology) |
| server FOCUSED (composer, bans, quality, AA, free-tier) | **66 pass / 0 fail** (172 assertions) | 3.0 s | the critical M1-adjacent suites |
| db FULL | **1132 pass / 1 fail** (140 files) | 70.7 s | fail = `LocationServiceMap > isolates location state…` (location-layer.test.ts:102) — REPRODUCES in isolation (6 extra tool names in received list → test drift, NOT the known InterruptError; **public-opencode InterruptError did NOT reproduce on the VM**) |
| learning (SKIP_LIVE_EMBED=1) | **330 pass / 2 skip / 0 fail** (1213 assertions) | 37.9 s | skips: live embed, scanned-PDF OCR (need live model env) |
| memory | **14 pass / 0 fail** | 1.7 s | |
| voice | **18 pass / 0 fail** | 32 ms | StreamingChunker + autocorrect incl. Arabic cases |

## Build (production server binary)

| Metric | Value |
|--------|-------|
| Command | `bun run build --filter=@diveeoi/server` |
| Result | **SUCCESS** — smoke test passed |
| Output | `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi` |
| Version | `DiveeOI 1.19.7` |
| Elapsed | **2 m 41 s** (163 s) |
| Note | build ran `bun add @ff-labs/fff-bun@0.9.4` (conditional-dep bootstrap) and saved lockfile |

## Learning pipeline — real RAG e2e (`scripts/rag-e2e.ts`)

**Genuine repo findings (script-level):**
1. `scripts/rag-e2e.ts:273` — `run.pipe(Effect.provide(Effect.void) as never)` crashes
   instantly under effect@4.0.0-beta.74 (`args[0] is not a function`) — the script
   cannot run at all on `feature/voice-mode` HEAD. (Same pitfall class PROJECT_LESSONS
   documents for `Layer.provideMerge`.)
2. `catch: () => null` inside the transformers-import `Effect.tryPromise` — a failed
   import aborts the whole `Effect.gen` with `null` instead of hitting the
   `if (!transformers)` graceful path (dead error-handling branch).
3. Harness copy fixes applied (VM copies under `packages/server/script/`, repo untouched):
   runner line → `Effect.runPromise(run as never)`; transformers resolved via
   `createRequire(packages/learning/package.json)`; import hoisted to module top level.
4. With fixes: parse ✓ chunk ✓ (9 chunks, 5 Arabic-touching, diacritics stripped).
5. Remaining blocker (recorded): `Pipeline.init` fails with
   `TargetedLearning.EmbedError: local_files_only=true or env.allowRemoteModels=false
   and file was not found locally at /tmp/tl-rag-models-…/Xenova/all-MiniLM-L6-v2/tokenizer.json`
   — the original script writes model files to a fresh mkdtemp dir, i.e. it expects a
   **pre-populated model cache** (the learning package's freeze/self-test flow). Next
   step: pre-download `Xenova/all-MiniLM-L6-v2` (fp32) into a stable dir
   (`/content/qa-models`) from the learning package's own transformers instance, point
   `modelDir` there in both harness scripts, rerun.
6. Real-book ingest (Frankenstein → embed → books.db → retrieval benchmarks) queued
   behind the same fix (`/content/ingest2.log`, writes `/content/bench-learning.json`).

## Monitoring notes

- VM load during server-full: 100% CPU 50 min, RSS ~4 GB peak, no OOM (oom_monitor untouched).
- Colab session status polled between stages; session remained IDLE→BUSY healthy.
- Keyring warnings on every colab-cli call are expected (no OS keyring; token from file).

---

# Session 2 — 2026-11-28 (CPU runtime; full functional campaign)

## Re-provisioning (recycle-resilient toolchain)

| Job | Result | Notes |
|-----|--------|-------|
| colab-cli re-auth | PKCE copy-paste OAuth flow | sandbox recycles wiped venv+token 3×; moved to `toolchain/pylibs` + durable `toolchain/colab-auth/` |
| bun install (frozen lockfile) | **26.2 s**, 2329 packages | bun 1.4.5 still fails photon_rs hunk #10 → 1.3.14 pin re-verified on fresh VM |
| Production build | **BUILD_EXIT:0** (~4 min incl. parallel model pre-download) | binary downloaded to sandbox: `evidence/…/binaries/diveeoi` (169 MB ELF) |
| MiniLM pre-download | `MODEL_CACHE_READY dims=1536(warmup)` in **2.44 s** | fp32 into `/content/qa-models`; `Pipeline.init` then loads offline (allowRemoteModels=false) ✓ |

## RAG e2e — final results (harness: `packages/server/script/rag-e2e-server.ts`)

| Phase | Result |
|-------|--------|
| Parse (bilingual synthetic book) | ✓ 1 page, outline ch1+ch2, Arabic present |
| Chunk | ✓ 2 sections, 9 chunks (5 Arabic-touching), diacritics stripped |
| Embed (real Transformers.js fp32) | ✓ dims=384, L2-normalized; photo-query 0.750 vs photo chunk |
| Store books.db | ✓ 9 chunks + vectors |
| Retrieve (BM25+dense+RRF+gate) | ✓ top candidate correct; Arabic heart query retrieves Arabic heart chunk (cross-lingual); scoping no-leak ✓ |
| Citation verify | ✓ real verifies, fabricated span fails |
| @book mentions | ✓ slug + quoted title resolve |
| **Eval golden set** | **recall@5 = 1.00, recall@1 = 0.75, MRR = 0.81**; false-refusal 0.00 |
| **F-CAL-1 (finding)** | Off-topic refusal FAILS at production defaults: "capital of France" scores **dense=0.688 ≥ minDenseScore 0.5** → gate passes. Teacher-MiniLM query-vs-passage cosine floor is high; only the student path carries recalibrated thresholds (query-encoder.ts:53). Fix: install student model or recalibrate teacher-path threshold (≈0.7 for MiniLM) or margin-based gate |

Harness bugs fixed during session (script copies only): sections INSERT 7-vs-6 placeholders; eval gate thresholds were zeroed (unmasked the F-CAL-1 behavior); golden-set q2 expected both heart chunks (Arabic+English); q5 made self-contained; stale-db `rmSync` in ingest.

## Frankenstein ingest (real full-length book, Gutenberg #84)

| Stage | Result |
|-------|--------|
| Fetch | pglaf mirror (gutenberg.org was **down for maintenance** — all 3 canonical URLs returned 913-byte HTML maintenance page) |
| Parse→chunk | **12,735 chunks** |
| Embed | **1292.9 s total = 9.91 chunks/s** (fp32, 2 vCPU; concurrent QA instance + gateway competing for CPU) |
| Store | ✓ 12,735 vectors in books.db |
| Dense query | **280 ms**, top hit = correct Frankenstein passage ("benevolent intentions…") |
| Gate-refusal query | 204 ms, fused results sane |
| BM25 | **4 ms** |
| Full JSON | `evidence/bench-learning.json` |

## Voice stack (packages/voice gateway + server bridge)

| Check | Result | Evidence |
|-------|--------|----------|
| G1 gateway mounted `/voice/*` | ✓ healthz ok; bridge auto-detects `127.0.0.1:4747` | — |
| G4 voice pill (M1) | ✓ renders; w/o gateway → graceful 503 + inline message; with gateway → **POST /voice/listen 200** + ticket | browser session `ses_ddd2d22deffe2wyInkdfRAK118` |
| G2 TTS | ✓ supertonic: 44.1 kHz 16-bit mono PCM WAV; streaming over WS (12 frames + tts-done); cache written 3.3 s audio / ~4 s per sentence first synthesis, warm ack <5 ms | `evidence/render-frame100.png` n/a — audio verified via `/cache/student-en.wav` (294,956 bytes RIFF) |
| G3 STT (vosk) | ✓ models en+ar downloaded (alphacephei); model load **0.74 s**; streaming partials converge; `stt-inject` → **stt-final with autocorrect** (`importnt`→`important`, distance 1) | scripts/stt-roundtrip.ts, stt-inject-test.ts |
| G5 session stream → TTS | partial: listen 200 ✓; full E2E requires an LLM teacher reply (no provider key) | blocked, see LLM section |
| G6 benchmarks | STT model load 0.74 s; TTS first synth ~4 s/sentence then cached; BM25-style latency n/a | this table |
| Deps | `packages/voice/.venv` (numpy, vosk, supertonic) required for python workers; **`bench-voice.ts` declared in package.json but missing from repo** (minor finding) | — |

## coenx-video (Phase H)

| Check | Result |
|-------|--------|
| validate recovery-title.cml | ✓ valid: 405 frames, 31 nodes, 13.5 s |
| vendor imagemagick | ✓ IM 7.1.2-36 linux-x64 |
| render (SVG/IM path, default profile) | ✓ **h264 1280×720 30 fps, 13.5 s, 618,943 bytes** |
| Findings | `--profile low` rejects the example's 30 fps ("frame rate must be 1–24") — profile vs composition fps conflict (minor); `--out` is rooted under the CML's directory, not cwd (behavior note) |
| Evidence | `evidence/render-test.mp4`, `evidence/render-frame100.png` |

## Full-app browser QA (agent-browser via SSH bridge tunnel `127.0.0.1:4210`)

| # | Flow | Result |
|---|------|--------|
| I1 | Login wrong-creds rejected | ✓ API 401 (note: no inline error text surfaced — UX nit) |
| I2 | Register → account claim → login | ✓ POST /api/auth/register 200, login 200, session persists across server restart; **register success panel never rendered after 200** (finding F-I-2, UX) |
| I3 | Open project dialog | ✓ folder search; searches only under HOME root (note: no up/path navigation) |
| I4 | New session → composer | ✓ draft URL, Send enable/disable, slash palette (init/review/skills), @ file picker fuzzy matches |
| M1 pill in composer + session | ✓ (see voice) | — |
| Settings V1 | ✓ tabs: General/Shortcuts/Servers/Features/LLM/Providers/Models/Tasks/Targeted Learning/Remote Sessions |
| i18n | ✓ 18 languages; Arabic switches all chrome strings — **but no RTL anywhere** (`html.dir` empty, zero `[dir=rtl]`) → **finding F-I-3 (medium)**; partial translation coverage (Terminal Shell row stays English, minor) |
| Targeted Learning settings (V2) | ✓ renders Setup flow: 8 steps (Probe→Recommend profile), "Not set up" + Start Setup; notes bge-m3 ~568 MB download on first run (not triggered — protects benchmark cache) |
| Memory UI | "Show the agent's working memory" button present in session view (not exercised — needs live agent turn) |

## Live LLM inference

**Blocked — no provider key available in this environment.** The app's provider layer
(`/provider`, models tab) is reachable but every chat turn requires configured provider
credentials. All non-LLM-dependent layers were verified above (composer, retrieval gate,
TTS streaming, session lifecycle). When a key is available: connect provider in Settings →
Providers → Models, send a session turn, verify `student-accepted` → TTS bridge E2E (G5).

## Session 3 (2026-11-29) — completion pass: bun 1.4 + typecheck + finding fixes

### bun 1.4 compatibility (patch root cause + fix)

| Check | Result |
|-------|--------|
| Root cause | committed photon patch hunk #10 carried one extra leading space on its three context lines (hand-edit artifact); bun 1.3's fuzzy applier tolerated it, bun 1.4's strict applier rejected it (`hunk #10 does not apply to photon_rs.js (expected at line 4509)`) |
| Fix | patch regenerated from pristine-tarball vs patched-file diff (`git diff --no-index`), canonical hunks |
| Matrix | `bun install --frozen-lockfile` **PASS under 1.4.4 / 1.4.5 / 1.3.14**, patched `photon_rs.js` byte-identical to the 1.3-produced reference each time (`scripts/test-patch-matrix.sh`) |
| VM arbiter | fresh clone on CPU VM `divee-qa3`, bun 1.4.5 install → clean, OPENCODE wasm-path marker present |
| Pins | `packageManager` → `bun@1.4.5`; self-hosted-ci examples → `oven/bun:1.4.5` |

### effect version alignment

| Experiment | Census (`turbo typecheck --continue=always`) |
|------------|---------------------------------------------|
| catalog = beta.83 (workspace) + plugin's transitive beta.83 | **137 errors**: server 71, db 25, api 15, coenx 13, llm 7, memory 6 (API drift: `Exit.value`, `Headers`, `Defect`/`Top`; `@effect/platform-node` is pinned beta.74) |
| catalog = beta.74 + root `overrides.effect = beta.74` (one copy everywhere) | **14/15 packages clean** (app + coenx verified 0 errors locally; db/llm/memory/api back to green); server retains its pre-existing Effect-beta typing debt (~19 errors, B4) |
| Decision | reverted to beta.74; override verified: `@opencode-ai/plugin` store link → `effect@4.0.0-beta.74` |

### Fix verification (local unless noted)

| Item | Verification |
|------|--------------|
| B1 app tooltip | `tsgo` exit 0, 0 errors |
| B5 coenx scripts | `tsgo` exit 0, 0 errors (13 → 0: map-callback return annotations `PhysicsBody/VisualNode/SceneInteraction`, hud typed `Expression`, `Scene`-annotated mappers) |
| M1 voice diagnostics | bridge.ts `override`, bridge.test.ts `server.port ?? 0`, plugin load-stage label — targeted fixes |
| F-CAL-1 gate | teacher fallbacks 0.45/0.5 → 0.7; learning suite on VM: EXIT 0 (330 pass) |
| F-I-2 register panel | old binary repro: POST 200 + form stuck (Solid non-reactive `if`); fixed with `<Show>`; fresh-DB instance: register → "Account created" panel → login → app shell ✓ |
| F-I-3 RTL | Settings → Arabic: `documentElement.dir = "rtl"`, lang `ar`; English round-trip → `ltr` ✓ |
| C3 migration `--check` | `bun run migration --check` → "No schema changes", exit 0 |
| Tests on VM (bun 1.4.5, unified beta.74) | learning EXIT 0 · voice EXIT 0 · memory EXIT 0 · server `src/voice` EXIT 0 |
| H4 audio artifacts | TTS WAV (294,956 B RIFF, session 2) + `build-sounds.ts` importable headless (`BuildSoundSystem`) |

**Still open (honest, session 3):** server Effect-beta typing debt (~19 errors, pre-M1, no runtime
impact — needs a dedicated effect-alignment pass on a ≥12 GB machine); Phase F live LLM + G5 live
E2E (no provider key); Phase J ops corners on a live VM (colab OAuth needs interactive
re-consent after the sandbox recycle). — *All but the typing debt and Phase J were closed in
session 4 (below); Phase J rows J1/J3-J5/J7/J8 + memory UI closed in session 5; the typing debt
partially resolved — coenx-video and app typecheck clean on bun 1.4.5/tsgo, `packages/server`
still SIGKILLs tsgo on this 4 GB box (kernel OOM even run alone — the ≥12 GB requirement is real).*

## Session 4 (2026-11-30) — G5 live voice E2E on the rebuilt sandbox stack

Environment: branch `qa-completion` @ `b01e799`; server binary rebuilt in-sandbox for the first
time (bun 1.4.5, 190 MB, `DiveeOI 1.19.7`, channel `qa-completion`); voice gateway
`bun src/server.ts` with python backend; supertonic-3 warm (EN rtf 2.34 / AR rtf 2.00,
44.1 kHz); vosk en+ar loaded; qa-f instance running the session-2/3 DB (copied onto the
channel-derived filename).

| Measurement | Result |
|-------------|--------|
| LLM turn (attached session) | **42.1 s** wall, `nvidia/nemotron-3.5-lightning:free`, on-topic streamed reply |
| Bridge chunking | 3 speakable sentences → `POST /voice/say` |
| TTS chunk 1 | audio 8.21 s, wall 7.58 s → **RTF 0.92** |
| TTS chunk 2 | audio 3.69 s, wall 6.23 s → **RTF 1.69** |
| TTS chunk 3 | audio ≈ 4.05 s (total **15.95 s** PCM @ 44.1 kHz 16-bit mono) |
| WS frames | tts-meta ×3, tts-audio ×≈172 (8192-byte slices), tts-done received |
| Artifact | `evidence/g5-live-turn.wav` — 8.22 s, 362,496 frames, RIFF verified via `wave` |
| Negative case | client attached to a different session → **0 audio bytes** (gateway 409 session filter) |
| Not captured | send→first-audio delta (G5 script consumes non-`tts-done` frames during the wait loop; per-chunk `wall_s` above is the synth latency) |

Compare session 2 (G2/G6, scripted teacher path): 44.1 kHz PCM frames + 294,956-byte
`/cache/*.wav` RIFF — session 4 exercised the same pipeline from a real streaming LLM turn.

## Session 5 (2026-11-30) — Phase J ops corners + memory UI on the live instance

Method: qa-f instance relaunched from the surviving session-4 binary + DB; probes run directly
against the live HTTP API (scripts/j_battery.py, j3_v2-v5, j5_probe.py); unit suites via
bun 1.4.5 (`bun test`, single packages); Go builds via go1.22.10 with GOTOOLCHAIN=auto.

| Measurement | Result |
|-------------|--------|
| J1 MCP stdio | build 12.5 MB `diveeoi-mcp` (go) → POST /mcp → **connected**; tools/list OK; 2 instance DBs opened (query-only WAL) |
| J3 unit semantics | **118 pass / 0 fail** (db/permission 10 · server wildcard+next+task 108) |
| J3 live | ask surfaced on bash ×4 (`per_*`), `reject` reply → 200 → tool blocked; deny-path auto-decision not reachable live (see checklist findings) |
| J4 JWT | access exp−iat **900 s** · refresh cookie Max-Age **345600 s** |
| J5 journal | hard kill mid-run → status/messages/tool-parts persisted → `/resume` runCount 1→2 |
| J7 OpenAPI vs SDK | served 200 paths (3.1.0) · SDK 67 urls · **67 matched / 0 missing** |
| J8 Go builds | self-hosted-ci runner **4.4 MB** (evidence/) · diveeoi-mcp **12.5 MB** |
| Typecheck census | coenx-video ✓ clean · app ✓ clean · voice (no script) · **server: tsgo SIGKILL (kernel OOM) even alone on 4 GB** |
| Memory UI | 4 screenshots `m-ui-1..4.png` (home, remote-sessions, add-host dialog, memory/features) |
| Browser errors | none (agent-browser errors empty across the pass) |
