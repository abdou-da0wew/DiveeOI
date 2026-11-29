# Worklog — 2026-11-27 Colab full-system test campaign (session 1)

## What was set up

- Google's official `google-colab-cli` v0.8.0 (github.com/googlecolab/google-colab-cli)
  installed at `toolchain/google-colab-cli/venv` (rebuilt on python3.13 after a sandbox
  recycle), authenticated via Google's remote copy-paste OAuth flow (PKCE persisted across
  turns by `scripts/colab_auth_start.py` / `colab_auth_finish.py`; refresh token at
  `~/.config/colab-cli/token.json`, 0600). Live auth verified with `colab sessions`.
- Colab runtime `divee-qa` provisioned (T4 15 GB, 2 vCPU, 12 GB RAM, 113 GB disk).
- Repo cloned on VM at `feature/voice-mode` @ `a1c8ce2`, bun **pinned to 1.3.14**
  (latest 1.4.5 fails the repo's patchedDependencies — photon_rs hunk #10), 2147 packages
  installed in 12.6 s.

## Results (all on the VM, timings in COLAB-BENCHMARKS.md)

- Typecheck (`turbo typecheck --continue=always`): **12/15 pass, 2m17s. Failures:**
  `@diveeoi/app` (prompt-input.tsx:1774 — voice-pill file, **M1 regression**),
  `@diveeoi/server` (~44 errors incl. `voice/bridge.ts`/`bridge.test.ts` — **M1 files** —
  plus pre-existing control-plane/provider/plugin/httpapi-exercise errors),
  `@diveeoi/coenx-video` (2 pre-existing script errors). Full log:
  `evidence/typecheck-all.log`.
- Tests: db **1132/1133** (the known `public-opencode` InterruptError did NOT reproduce;
  new isolated-reproducible failure `LocationServiceMap` — test drift: expected tool list
  missing 6 newer tool names), learning **330/332 (2 skips)**, memory **14/14**,
  voice **18/18**, focused server suites (composer/bans/quality/AA/free-tier) **66/66**.
  The FULL server suite exceeds 50 min at 100% CPU on 2 vCPU → killed, focused approach
  used (same as the repo's own WORKLOG methodology).
- Build: production server binary **built successfully** in 2m41s —
  `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi`, smoke passed, version
  `DiveeOI 1.19.7`. Binary is self-contained (UI embedded as base64).
- Learning/RAG: `scripts/rag-e2e.ts` found **broken at HEAD** (Effect pipe crash at the
  runner line + dead `catch: () => null` branch). Harness-fixed VM copies run: parse/
  chunk assertions pass (incl. Arabic normalization); embed + retrieval + real-book
  ingestion (Frankenstein) running/pending on the VM.

## Still open (next session picks up from the VM — jobs persist there)

1. Collect rag-e2e + real-book ingest results (`/content/rag2.log`, `/content/ingest2.log`,
   `/content/bench-learning.json`) → fill Phase E rows.
2. Download the built binary → isolated QA instance in the sandbox → full browser QA
   (Phases I/J), voice stack live test (Phase G), coenx-video render (Phase H).
3. Live LLM inference (Phase F) needs a provider API key — none in the repo (only
   `.env.example`); user must supply one.
4. Fill remaining checklist rows (I1–I25, J1–J8, E–H, L) + final worklog commit.

## Evidence files

- `download/voice-mode/COLAB-TEST-CHECKLIST.md` (master, live-filled)
- `download/voice-mode/COLAB-BENCHMARKS.md` (timings + monitoring)
- `download/voice-mode/evidence/typecheck-all.log`
- Scripts: `scripts/divee_vm_*.sh`, `scripts/rag-e2e-server.ts` (harness copy),
  `scripts/book-ingest-server.ts`, `scripts/run_rag.sh`, `scripts/colab_auth_*.py`

---

# Worklog — 2026-11-28 (session 2: full functional campaign on fresh CPU runtime)

## Environment resilience (the recycle problem, solved)

The sandbox recycled repeatedly mid-campaign, wiping the venv, repo clone and OAuth token
each time. Now recycle-proof: colab-cli installs to `toolchain/pylibs` (+ `scripts/colab`
wrapper), token auto-backed-up to `toolchain/colab-auth/token.json` by the finish script,
repo restorable instantly from `toolchain/DiveeOI.bundle` (57 MB, no network), and
`scripts/env-restore.sh` restores all of it in one call.

## VM re-provisioning

- `divee-qa` re-created (CPU runtime — conserves compute units; nothing in the campaign
  needs CUDA). bun re-pinned 1.3.14 (1.4.5 still fails photon_rs patch hunk #10).
- Bootstrap → build (`BUILD_EXIT:0`) + MiniLM pre-download ran in parallel; model cache
  `/content/qa-models` ready in 2.44 s → `Pipeline.init` offline load now works.
- Built binary downloaded to sandbox `download/voice-mode/binaries/diveeoi` (169 MB ELF).

## Results (full details in COLAB-BENCHMARKS.md §Session 2)

- **RAG e2e**: recall@5 **1.00**, MRR 0.81; cross-lingual Arabic retrieval ✓; citation
  verify ✓. **Finding F-CAL-1 (important)**: production default gate `minDenseScore=0.5`
  cannot refuse off-topic queries with teacher-MiniLM ("capital of France" → dense 0.688);
  only the student-model path carries recalibrated thresholds.
- **Frankenstein ingest**: 12,735 chunks @ 9.91 ch/s; dense query 280 ms with correct top
  hit; BM25 4 ms. gutenberg.org was down for maintenance → pglaf mirror used.
- **Browser QA** (agent-browser ↔ SSH bridge tunnel → `127.0.0.1:4210`): login/register/
  claim/session persistence ✓, composer (slash palette, @ file picker) ✓, settings tabs ✓
  (incl. Targeted Learning setup UI), i18n 18 languages ✓ — **finding F-I-3**: Arabic
  selected but no RTL (`dir` never set); **F-I-2**: register 200 → success panel never shown.
- **Voice stack live**: gateway on :4747 (python workers via `packages/voice/.venv`:
  numpy/vosk/supertonic). Pill → `/voice/listen` 200; TTS streams 44.1 kHz PCM frames over
  WS (12 frames + done) and via `/cache/*.wav` (294,956-byte RIFF verified); vosk STT
  partials + `stt-inject` → final with autocorrect (`importnt`→`important`). Model load
  0.74 s. Minor: `bench-voice.ts` declared but missing.
- **coenx-video**: validate ✓ (405 frames) → render ✓ **h264 1280×720 13.5 s, 618 KB**
  (vendored IM 7.1.2-36). Minor: `--profile low` rejects 30 fps compositions; `--out`
  rooted under the CML dir.
- **Live LLM**: blocked — no provider key in the environment (Settings → Providers needs
  credentials). Everything not requiring a provider turn was verified.

## Evidence added (session 2)

- `download/voice-mode/evidence/bench-learning.json` (Frankenstein bench)
- `download/voice-mode/evidence/render-test.mp4` + `render-frame100.png` (coenx-video)
- `download/voice-mode/binaries/diveeoi` (built server binary)
- Scripts: `scripts/qa-tunnel.py` (paramiko SSH bridge tunnel), `scripts/stt-roundtrip.ts`,
  `scripts/stt-inject-test.ts`, `scripts/qa-keygen.py`, `scripts/env-restore.sh`

## Still open

1. Live LLM turn + G5 full E2E (session stream → spoken reply) — needs provider key.
2. F-CAL-1 fix (recalibrate teacher-path gate threshold or ship student model) — code change, owner: repo.
3. F-I-2/F-I-3 UX fixes (register success panel, RTL direction) — code changes.
4. Memory UI + Remote Sessions screens need a live agent turn to exercise.

## Session 3 — 2026-11-29 (sandbox + CPU VM `divee-qa3`, branch `qa-completion`)

- **bun 1.4 unblock (the owed patch work)**: regenerated the photon-node patch — the
  committed hunk #10 had one extra leading space on its context lines (hand-edit
  artifact); bun 1.4's strict applier rejected what 1.3 fuzz-matched. New patch
  verified byte-identical under 1.4.4 / 1.4.5 / 1.3.14; `packageManager` →
  `bun@1.4.5`; CI images → `oven/bun:1.4.5`. Repo is no longer locked to 1.3.14.
- **effect single-version**: catalog beta.83 probe regressed the map 24→137 errors
  (llm/db/memory drift; `@effect/platform-node` pinned beta.74) → reverted; root
  `overrides.effect = 4.0.0-beta.74` unifies `@opencode-ai/plugin`'s transitive
  effect with the workspace copy (brand/Headers splits gone by construction).
- **Typecheck fixes**: app voice-pill tooltip (TooltipKeybind→Tooltip), server
  bridge `override` + `server.port ?? 0`, plugin load-stage label, coenx-video
  composition literal typing (map annotations + `Expression` hud). app and
  coenx-video verified 0 errors locally; server keeps ~19 pre-M1 Effect-beta
  typing errors (B4 [!]) — needs a ≥12 GB machine for tsgo (2 GB sandbox OOMs).
- **F-CAL-1**: teacher-path gate fallbacks 0.45/0.5 → 0.7 in `session/turn.ts`;
  learning suite re-run on VM (330 pass, EXIT 0).
- **F-I-2**: register success panel was unreachable (Solid `if` instead of
  reactive `<Show>`) — reproduced on the old binary, fixed, verified live on a
  fresh-DB instance (claim → register 200 → panel → login → app shell).
- **F-I-3**: `html.dir` now follows the locale (ar → rtl); verified live via the
  settings language picker, round-trip to English → ltr.
- **Quick rows**: C3 `migration --check` exit 0; C4 `git diff --check` (patch
  blank-context convention noted); D4 binary downloaded (169 MB) and used for a
  full isolated browser QA instance; H4 audio artifacts (TTS RIFF + build-sounds
  module); J6 adaptive GC observed live ("constrained" profile, gc 12 s).
- **Blockers**: Phase F live LLM + G5 live E2E (no provider key); Phase J ops
  corners + server full-map re-run (colab OAuth token lost with the second
  sandbox recycle — interactive re-consent required; VM `divee-qa3` verify.log
  had confirmed bun 1.4.5 install + all four test suites green before that).
