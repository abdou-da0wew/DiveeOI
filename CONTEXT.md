# CONTEXT — DiveeOI current engineering hand-off

- **Snapshot:** 2026-12-16 current-checkout overlay; sections below retain historical feature-audit notes from 2026-12-04
- **Repository:** `/home/ababado/DiveeOI-ai-learning-update`
- **Current branch:** `task/coenx-phase3-completion`
- **Current HEAD:** `8d9d1d3` (COX-3 implementation/tests commit); documentation and handoff synchronization are being committed separately.
- **Current Coenx handoff:** `docs/handoffs/coenx-phase3-composition-v2-handoff-2026-12-16.md`
- **Current Coenx context:** `context.md`
- **Runtime:** repository-local Bun at `~/.bun/bin/bun`; the exact version was not recorded during this documentation refresh

`WORKLOG.md` remains chronological, `CHANGELOG.md` records release-facing changes, and `DECISIONS.md` records durable technical choices. COX-3.1–3.5 are accepted: the Coenx suite passed 232 tests / 806 assertions, the Coenx and server typechecks passed, and the DB-focused Coenx tests passed 19 tests / 41 assertions. The DB package-wide typecheck still has a DOM-global configuration gap in its imported browser-source graph. Composition V2 is the latest authoring/serialization contract; current execution/render/physics remains V1 behind a guarded compatibility projection, not a native V2 runtime. This file preserves the wider DiveeOI feature context and older 2026-12-04 audit details. For the active Coenx implementation state, do not use those historical branch/HEAD references: read `context.md`, the current dated Coenx handoff above, and the live execution tracker. Previous deployment observations are historical; do not infer the current running service version from this checkout.

## Repository and deployment state

- The working tree contained several independent feature areas when this pass resumed. All edits were preserved and split into category-specific commits on `dev`; the commit breakdown and verification boundaries are recorded in `WORKLOG.md`.
- This source pass includes expanded Rich UI parsing/rendering (Learning and platformer components), exam validation, more conservative Targeted Learning resource/grounding policy, bounded workspace indexing, and both inbound and outbound SSH work. Outbound Remote Sessions provide server-owned OpenSSH discovery, encrypted shared profiles, strict `known_hosts` verification, host-aware per-session context, SFTP discovery/writes, agent-tool routing, and Settings/session attach UI. See `docs/remote-sessions.md`.
- Remote profiles and SSH key material belong to the DiveeOI server account. Profiles are server-wide for the instance, not isolated by browser account. Secrets are encrypted with AES-256-GCM and an owner-only key file; back up both files together.
- Host keys are verified against the server account's OpenSSH `known_hosts` file. Unknown or changed keys fail closed. Do not disable this check or treat unverified `ssh-keyscan` output as trusted.
- The tracked `.githooks/commit-msg` hook is enabled in this checkout with `core.hooksPath=.githooks`; it adds DiveeAgent's GitHub noreply co-author trailer exactly once. See `.githooks/README.md`.
- Verification: server and app typechecks passed; the focused remote suite passed 7 tests / 21 assertions; the live local-SSH smoke passed; Oxlint and Biome focused checks passed. A direct one-worker browser run passed both Remote Sessions specs earlier, but the final isolated-port package-script retry was not confirmed. The Vite production app build did not complete; the native single-target server build had passed in an earlier run before the last verification refinements. See `WORKLOG.md` for exact boundaries.
- The app's Vite/Playwright proxy defaults to backend port `4097` and uses `VITE_DIVEEOI_SERVER_HOST` / `VITE_DIVEEOI_SERVER_PORT`.
- The commit series is published on `origin/dev`. No production deployment, database migration, or service restart was performed; never infer deployment from local source or build output.

## Video generation and motion-graphics skill research

- The code-first video engine foundation lives in `packages/coenx-video/`; package architecture and current boundaries are documented in `docs/coenx-video.md`. It has distinct standard MP4 and interactive-project exports. It must not be described as fully product-integrated merely because the package and skill files exist.
- Project skills are discoverable under .agents/skills/, including the core authoring guide, renderer/validation guidance, visual styles, explainer variants, motion inserts, optional object separation, typography, physics, accessibility, and sound design. The server Skill service scans project skill files. Coenx now has capability/validation/export/pack/lesson/audio/media-check tool paths and an app session side-panel preview/viewer. The current audit still finds no registration for the described coenx_video_preview and coenx_video_reference names, a packaged-binary render output path mismatch with session file serving, and a generic pack implementation behind coenx_video_lesson rather than a separately provenance-verified lesson builder. Targeted Learning and Coenx should not be described as fully end-to-end grounded lesson authoring until that path is fixed.
- `third_party/motion-graphics/` is a git submodule pinned at `3d83d987d658601d8a1269eb691622bdcd427335` from `Barty-Bart/motion-graphics` (MIT). Original upstream skill/source files are kept unchanged; DiveeOI-specific rewrites live in `.agents/skills/`.
- `docs/research/motion-graphics/` archives the Awesome Claude page, its downloaded skill and page assets, all 17 full prompt templates, and an additional coenx compatibility map. The page's own FAQ permits copying its prompt templates; the archive retains the source URL/update date rather than inventing an SPDX license. Upstream fonts, icons, SFX and music have separate license/credit notices that must remain with any redistributed assets.
- Focused Coenx package, DB tool, and Rust native test suites passed; project skill frontmatters and the source archive were checked, the JSON prompt archive contains 17 styles, and the upstream repository is pinned as a submodule. A full workspace typecheck, FFmpeg output render, browser playback E2E, and Targeted Learning-specific route integration were not part of this pass.

## Targeted Learning — current implementation

- The feature lives in `packages/learning`; the server mounts its API under `/targeted-learning`, and the SDK exposes the configuration contract.
- Book indexing uses the pinned BGE-M3 teacher to create passage vectors. The query-time contract remains 1024-dimensional, CLS-pooled, and L2-normalised so a distilled student can query existing indexes without re-embedding books.
- Query encoder policy is `auto | student | bge-m3`. `auto` selects a student only when an installed student manifest is marked promoted; otherwise it uses BGE-M3. `unloadTeacherAfterIndexing` defaults to `true`, while still respecting a chat configuration that explicitly needs the teacher.
- Retrieval engine policy is `auto | native | typescript`. `auto` uses the native Rust engine when its binary is installed and otherwise uses the TypeScript path. Both use the same retrieval contract. The Rust child is persistent NDJSON, not a per-query process; TypeScript retains policy decisions such as query rewriting, gate checks, and parent expansion.
- The native engine supports FTS5/BM25, dense cosine over stored vectors, reciprocal-rank fusion, pre-top-K score reporting, persistent `--serve`, evaluation, and additive vector BLOB compaction. BLOB storage remains compatible with the older base64-text vector column.
- The training toolkit builds query/teacher-target datasets, supports captured real queries, creates a larger Arabic/English/French synthetic query pool from passage text without inventing facts, trains and exports the student, evaluates held-out retrieval slices, and promotes only when the promotion gates pass.
- Evaluation now records per-tag and per-language-pair metrics, uses a cross-lingual sample floor, records skipped slices in the promotion manifest, and passes the selected book IDs into Rust-engine evaluation. ONNX export uses trace-safe manual attention. Egyptian Baccalaureate corpus OCR workers can run in parallel across pending books, and the Wikipedia corpus builder appends idempotently.
- The app settings UI exposes the retrieval engine, query encoder, and teacher-unload controls in the Targeted Learning settings flow. The generated SDK types were refreshed in `2868dc7`.
- A training toolkit or a promotion mechanism does not prove a promoted student is installed. Check the local `divee-student.json` manifest and evaluation report before making a deployment claim.

## Composer/provider incident

`COMPOSER_INCIDENT_HANDOFF.md` remains the detailed historical incident analysis for catalogue visibility, routing safety, provider credentials, quota cooldowns, settings parity, and the preferences composite-key fix. It is not the current release-status document. The isolated no-route browser QA and November 3 full verification evidence remain under `docs/qa/` and `WORKLOG.md`. Real upstream provider authentication/quota-cycle checks were not completed in that verification because authorized external credentials were unavailable.

## Verification boundaries

- The most recent recorded full monorepo typecheck, production build, and DB/server/app suite results are in the November 3 section of `WORKLOG.md`.
- Source changes landed after that verification, including November 4 settings/UI and ingestion work and November 5–6 training/evaluation/SDK changes. Those later commits must not inherit the November 3 test counts by implication.
- This documentation pass does not claim that the entire test matrix was rerun. Any new focused checks performed during this refresh are recorded in the November 6 worklog entry and release hand-off.
- Before a production rollout, rebuild from the exact source commit being deployed, run the relevant checks, verify database backups/migrations, and obtain explicit approval before privileged service operations.

## Current feature audit — 2026-12-04

The detailed current status is [`docs/research/FEATURE_STATUS_2026-12-04.md`](docs/research/FEATURE_STATUS_2026-12-04.md); its source package is [`reports/scientific-research/00-README.md`](reports/scientific-research/00-README.md). This section supersedes earlier feature-readiness statements below when they conflict.

- **Coenx Video:** standard MP4 and interactive `.coenx4` paths exist. A fresh 44-body live-physics benchmark measured a 0.0629 ms/step median over five runs; this is not full-frame or MP4 export performance. Packaged output-path and `coenx_video_lesson` integration limitations remain.
- **Targeted Learning:** FTS5/BM25 + dense retrieval + RRF and separate book/student stores are implemented. Current defaults are `minDenseScore=0.5`, `minFusedScore=0.1`, and `grounding.verify="flag"`. Source review found book-tool session-scope gaps, a teacher-only `book_search` query-encoding path, and fail-open grounding error handling.
- **Voice:** Vosk partials, Faster-Whisper refinement, Supertonic-3 TTS, draft-first interaction, and Arabic/English support are implemented. `packages/voice` tests pass 18/18, but the Dec 1 browser QA did not complete the gateway WebSocket connection. Global gateway state/broadcasting and gateway authentication boundaries require hardening.
- **Adaptive resources:** current controller thresholds are 4,608 MB/60%, 3,584 MB/50%, and 768 MB/12%, with a 90-second sampling interval. The inspected 7,165 MB / 2,514 MB available / 8-core HDD host selects `constrained`. Some existing semaphores and caches do not dynamically resize after profile changes.
- **Working tree at checkpoint:** research and report assets are untracked under `reports/`; `packages/app/s18-ui-probe.ts` is a separate pre-existing untracked file. The documentation refresh does not alter application source or commit/push changes.

Verification counts and their boundaries are recorded in the feature-status audit. Earlier November hand-offs and logs remain historical records, not evidence of current production deployment.
