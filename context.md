# Live context: Coenx Canvas-first interactive simulation

**Last reconciled:** 2026-12-16, Africa/Cairo (COX-3.1 through COX-3.5 accepted; branch publication in progress).
**Purpose:** authoritative continuation context for any AI agent resuming this work.  
**Current handoff:** `docs/handoffs/coenx-phase3-composition-v2-handoff-2026-12-16.md`
**Latest checkpoint:** `docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md` (final Phase 3 acceptance evidence; runtime V1 adapter boundary remains explicit)
**Latest completed evidence:** `docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md`
**Source conversation:** HAR capture `6b1eafca-5390-83ea-9f03-f4ce58ed9b80`, titled “Reconstruct Chat Transcript”. Full transcript bundle: `/home/ababado/Junk/oai/chatgpt_web/6b1eafca-5390-83ea-9f03-f4ce58ed9b80/reconstructed-diveeoi-context/`.

## 1. Mission and scope

Continue the approved Coenx Canvas-first interactive simulation plan in:

`/home/ababado/DiveeOI-ai-learning-update`

This is a broad product/runtime/agent architecture effort. The goal is an interactive Canvas-first simulation and educational-video runtime with:
- a restricted, versioned authoring language and typed AST;
- a versioned composition schema and reusable scene graph;
- Canvas2D/WebGL2 rendering with explicit capability parity and fallback behavior;
- deterministic rigid-body physics, input routing, snapshots and replay;
- isolated command execution, session-scoped artifact delivery and internal documentation;
- agent skills/tool contracts/LSP metadata generated from executable sources;
- fail-closed verification, private provenance and atomic publication.

This is not just a chat archive formatting task. The user explicitly requested a complete engineering handoff and continuation of the prior implementation.

## 2. Authoritative project documents

Read these first, in this order:

1. `docs/plans/coenx-canvas-first-interactive-simulation-plan.md` — approved architecture/product plan. S01–S20 are approved and implementation authorization was granted.
2. `docs/plans/coenx-canvas-first-interactive-simulation-TODO.md` — live execution ledger with stable COX task IDs. Parent tasks cannot be DONE while children remain open.
3. `docs/plans/coenx-canvas-phase0-baseline-2026-12-12.md` — original baseline and preservation inventory.
4. `docs/plans/INDEX.md` — plan index.
5. `docs/plans/coenx-video-renderer-roadmap.md` — existing renderer roadmap. It remains a separate, complementary source of truth; do not replace it.
6. `docs/coenx-video.md` — current architecture, tool surface, capability limits and generation rules.
7. `.agents/skills/coenx-video/SKILL.md` and `packages/db/src/plugin/skill/bundled/coenx-video/SKILL.md` — workspace and bundled authoring guidance; they must remain byte-identical.
8. `WORKLOG.md` — engineering history.
9. `docs/plans/evidence/` — historical baseline/protection evidence and the new 2026-12-13 packaged-server evidence.

The current 2026-12-16 Phase 3 handoff contains the detailed snapshot, implementation decisions, acceptance results, runtime boundary and next actions.

## 3. Non-negotiable architecture and working rules

1. Normal filesystem tools and Coenx artifact APIs are separate systems.
   - Normal FileApi, ordinary read/edit/write, upload/list and filesystem tools stay path-based and retain their existing behavior.
   - Coenx generated artifacts use a dedicated session-scoped catalog and opaque artifact IDs.
   - Never reinterpret ordinary paths as artifact IDs or vice versa.
   - Only the Coenx generated-artifact flow and viewer migrate to artifact IDs.
2. Artifact list/read/delete/upload operations must authorize against the owning session. Never return absolute host paths or internal storage keys.
3. Sandbox execution must fail closed. If OS isolation or mount checks fail, do not fall back to a host shell, a plain cwd change or a home-grown syscall sandbox.
4. Standard virtual mounts: `/workspace`, `/inputs`, `/artifacts`, `/docs`, and ephemeral `/tmp`. Workspace/inputs/docs are read-only. Artifacts and tmp are bounded writable mounts.
5. Public `.coenx4` metadata is allowlisted. Keep private prompts, skills, agent profiles, tool internals, verification traces, user/session identifiers, credentials, storage keys and host paths out of public package metadata.
6. Deliver generated artifacts through the artifact catalog. Do not leak BunFS or temporary host paths into agent-visible output.
7. Preserve all pre-existing user/parallel-agent work. No reset, clean, stash, checkout, bulk formatting, index repair, force commit or staging as cleanup.
8. Check system memory and process pressure before heavy builds/tests. This host is resource-sensitive.
9. Mark a task DONE only after its own acceptance evidence passes. A typecheck does not prove browser behavior. A sandbox unit test does not prove packaged server end-to-end behavior.
10. Keep the current canvas-first plan and the older renderer roadmap separate and cross-referenced.
11. Always inspect the real index and active lock owner before Git operations. On 2026-12-13 the user explicitly authorized a backup, stash, Git repair and commits; the stale zero-byte lock was preserved rather than discarded.

## 4. Repository and environment snapshot

- Repository: `/home/ababado/DiveeOI-ai-learning-update`
- Branch: `task/coenx-phase3-completion`
- Current HEAD: `8d9d1d3ba501f52820ccb5b0b54fc6d2e77876cb` (COX-3 implementation/tests commit); docs/context sync is being committed separately. This branch is ahead of origin/dev by one commit; remote task branch and PR are not yet published.
- Environment during this continuation: Ubuntu 26.04.1 LTS, Bun 1.4.5, server TypeScript check via `tsgo --noEmit`.
- Host RAM: 7 GiB total; check `free -h` and `uptime` before resource-intensive work.
- Packaged server build output: `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi` (ELF x86-64, 190,671,024 bytes at the last check).

### Git recovery and current safety state

The user explicitly authorized backup, stash, Git repair, verification and commits on 2026-12-13. This has been completed in a recoverable sequence.

- Original recovery snapshot: `/tmp/diveeoi-recovery-20261213/` (raw `.git` archive, exact original index, tracked patch, untracked archive, porcelain snapshot, restore instructions, hashes).
- Large runtime assets: `/var/tmp/diveeoi-recovery-20261213/artifacts.tar.zst` (2,477,067,626 source bytes; archive checksum verified).
- Final committed-state metadata: `/var/tmp/diveeoi-recovery-20261213/final-state/` (raw `.git` archive, index, branch/HEAD, bundle and SHA-256 manifest). The earlier `post-commit/` directory is a prior checkpoint.
- Isolated reconstruction of the original state matched the original `git status --porcelain=v2 -uall` byte-for-byte.
- The first malformed stash was preserved at `refs/archive/pre-git-repair-invalid-stash`; a normalized replacement stash is valid at `stash@{0}` and was replay-tested with `--index` in an isolated repository.
- The zero-byte stale `.git/index.lock` was preserved at `.git/index.lock.stale-backup-2026-12-13`. There is no active `.git/index.lock`.
- Phase implementation/evidence commits, all authored by Abdou: `37abd9d` Coenx pipeline/contracts; `d4328c3` voice; `a0a637f` runtime; `c730089` patch cleanup; `674f26f` packaged parity and phase handoff; `5633b36` physics fixture corpus; `ec8ee49` fixture milestone docs; `b97e175` isolated physics benchmark harness/results; `4955136` benchmark evidence/tracker/handoff. Later context/handoff pointer refresh commits are documentation-only and do not change source implementation.
- The 2026-12-15 continuation snapshot is preserved at `/tmp/diveeoi-resume-backup-20261215-001016/`. It includes the exact index, patches, branch/HEAD metadata and the 570 non-artifact untracked files captured at that checkpoint. COX-3.2 edits are under `checkpoint-phase3-2/`. The current COX-3.3 model/test snapshot is under `checkpoint-cox33/`; all 23 entries in its SHA-256 manifest verified. The 2.4 GB `artifacts/` supplies remain un-copied; their inventory is `artifacts.inventory.tsv`.

Current recovery instructions: see `/tmp/diveeoi-recovery-20261213/RESTORE.md`. The raw `.git` archive is authoritative because this repository is shallow and a bundle-only clone did not include all parent history.

## 5. Current tracker status

The tracker has 101 subtasks:

| Area | Checked | Open | Deferred |
|---|---:|---:|---:|
| Phase 0 — existing work and infrastructure | 40 | 0 | 0 |
| Phase 1 — approved contracts/specs | 8 | 0 | 0 |
| Phase 2 — physics selection spike | 6 | 0 | 0 |
| Phase 3 — schema and scene graph v2 | 5 | 0 | 0 |
| Phase 4 — Canvas-first runtime | 0 | 7 | 0 |
| Phase 5 — physics integration/replay | 0 | 6 | 0 |
| Phase 6 — agent language/docs/LSP | 0 | 12 | 0 |
| Phase 7 — verification and publication | 0 | 7 | 0 |
| Phase 8 — deferred extension/3D scope | 0 | 0 | 4 |
| Phase 9 — performance/docs rollout/release | 0 | 6 | 0 |
| **Total** | **59** | **38** | **4** |

The four Phase 8 items are deliberately deferred, not forgotten. Phases 0, 1, 2 and 3 are complete. COX-3.1 through COX-3.5 are checked with Phase 3 acceptance evidence dated 2026-12-16. Phase 4 — Canvas-first runtime — is next; Phases 5–7 and 9 remain open. Counts are 59 checked, 38 open, and 4 deferred. Composition V2 is not yet a native V2 solver/renderer: current runtime consumption uses a guarded V1 compatibility projection.

### Phase 0 closure — COX-0.5.12 PASS

The compiled Linux server was driven through a real model-issued `coenx_sandbox_exec` call using a local OpenAI-compatible mock provider. The command ran inside Bubblewrap, exited 0, and imported a 29-byte `text/plain` artifact with opaque ID `art_1c1d039c-2f27-4dbd-84e7-ef8839a51997`. Read-by-ID returned HTTP 200 with byte-for-byte equality and matching SHA-256. A second session saw an empty list and received HTTP 400 when reading the first session's artifact. Exact request, IDs, build ID, binary hash and result are recorded in `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`.

### Phase 2 — Physics selection spike

- **COX-2.1 DONE** — eight engine-independent JSON fixtures v1, seeded generation, validator, stable IDs, fixed 1/60 s step and replay checkpoint hashes. Evidence: `docs/plans/evidence/coenx-phase2-physics-fixtures-2026-12-13.md`. Current solver explicitly rejects joint fixtures because it has no joint model.
- **COX-2.2 DONE** — Five candidates compared on the shared eight-fixture corpus in five isolated, order-rotated process rounds (15 measured full-fixture runs per candidate/fixture). The current Box2D 3.3.0 candidate won all eight supported external 2D fixture categories. Accepted raw result: `packages/coenx-video/benchmarks/physics/results/physics-matrix-rotated-2026-12-14T06-07-40.774Z.json`. Evidence: `docs/plans/evidence/coenx-phase2-physics-benchmark-2026-12-14.md`.
- **COX-2.3 DONE** — Cold import/WASM initialization, installed/runtime asset bytes, process memory, per-step percentiles, checkpoint capture and native snapshot restore were measured. Box2D 3.3 and Rapier 2D/3D native restore hashes passed all supported fixtures and rounds; Box2D 3.1 wrapper 4.2.0 exposes JSON state checkpoints only.
- **COX-2.4 DONE** — Same 2D physics fixture matched across Bun live, Bun fallback, standard bake/native sidecar, compiled Canvas browser, unpacked `.coenx4` player and decoded MP4. Numeric simulations match to 9 decimal places; browser/MP4 pixel centroids stay within 1.25 px. Fixed live collision slop from 0.01 to the fallback/native 0.001 px. Evidence: `docs/plans/evidence/coenx-phase2-renderer-parity-2026-12-14.md`.
- **COX-2.5 DONE** — Exact versions/source commits, license files, dependency graph, deterministic guarantees and upgrade policy reviewed. npm audit reported zero vulnerabilities for the pinned candidate graph. Box2D snapshot images are experimental and runtime-version-bound. Evidence: `docs/plans/evidence/coenx-phase2-dependency-review-2026-12-14.md`.
- **COX-2.6 DONE** — Selected Box2D 3.3.0 through `box2d3-wasm@7.0.1` as the one canonical 2D engine for Phase 5 integration. Rapier 2D remains the tested fallback, not a second production runtime dependency. Selection trade-offs and upgrade/snapshot caveats: `docs/plans/evidence/coenx-phase2-engine-selection-2026-12-14.md`.

### Phase 3 — Core schema and scene graph v2

- **COX-3.1 DONE** — Defined the composition v1/v2 wire-type and migration contract, one pure version-dispatch boundary, canonical validation order, version-domain separation (composition vs `.coenx4` manifest vs CML), complete JSON ingress inventory, compatibility rollout and COX-3.5 migration test matrix. Exact v2 group/constraint field mapping remains deferred to COX-3.2/3.3. Contract: `docs/plans/coenx-composition-v2-schema-and-migration-contract.md`.
- **COX-3.2 DONE** — hierarchical groups and reusable prefabs/components delivered as a model/resolver feature; evidence and runtime boundaries are recorded in `docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md`.
- **COX-3.3 IN PROGRESS (unchecked)** — schema and validation groundwork exists for constraints, 2D/3D physics, and private verification records. No solver, runtime adapter, persistence store, or publication gate is implemented. Current checkpoint: `docs/plans/evidence/coenx-phase3-cox33-schema-validation-wip-2026-12-15.md`.
- **COX-3.4** Align CML and typed builder output to the same schema.
- **COX-3.5** Test legacy v1 fixtures and explicit migration behavior.

### Phase 4 — Canvas-first runtime

- **COX-4.1** Make WebGL2 the default on capable devices.
- **COX-4.2** Make Canvas2D a complete tested fallback.
- **COX-4.3** Paint all visuals/control appearances into the single visible Canvas.
- **COX-4.4** Implement centralized event-driven pointer/touch/stylus/keyboard/focus routing.
- **COX-4.5** Implement semantic/focus bridges and native text input bridge only where needed.
- **COX-4.6** Implement hit testing, transformed coordinate mapping, input coalescing and latency instrumentation.
- **COX-4.7** Implement shader cache/lazy compilation, context-loss recovery, resource governor and backend parity tests.

### Phase 5 — Physics integration and replay

- **COX-5.1** Build one canonical physics adapter.
- **COX-5.2** Implement fixed-step 60 Hz accumulator and deterministic event ordering.
- **COX-5.3** Implement deterministic input log, snapshots, rewind/seek and replay hashes.
- **COX-5.4** Map physics transforms/events into the shared scene graph.
- **COX-5.5** Define overload behavior preserving simulation correctness while degrading rendering independently.
- **COX-5.6** Prove browser/MP4 parity under the deterministic contract.

### Phase 6 — Agent specification, restricted language and built-in documentation

- **COX-6.1** Build storyboard/project-contract/test-intent stage for educational/explainer requests.
- **COX-6.2** Implement restricted `.coenx.ts` parser, type checker, AST lowering, bounds, diagnostics and deterministic execution.
- **COX-6.3** Implement active Coenx LSP: completion, hover, diagnostics, references, symbols and code actions.
- **COX-6.4** Build versioned built-in docs engine/internal docs browser with search, navigation, examples, related docs and pin/attach.
- **COX-6.5** Author Coenx Video docs covering schema, syntax, APIs, scene graph, Canvas, input, physics, timeline, determinism, packaging, verification and troubleshooting.
- **COX-6.6** Author Motion docs covering story/pacing, easing, transitions, camera, composition, typography, layout and recipes.
- **COX-6.7** Author DiveeOI docs covering app/session setup, provider configuration, Voice/TTS, Targeted Learning, provenance, tools/plugins, artifacts, sandbox and orchestration.
- **COX-6.8** Build internal agent bootstrap and role profiles that expose docs collections and session sandbox.
- **COX-6.9** Build skill packs for authoring, motion design, explainers, physics/interactions, assets/media and verification/repair.
- **COX-6.10** Define versioned plugin/tool contracts, slash commands, lifecycle hooks, setup recipes and capability-aware examples.
- **COX-6.11** Generate/reconcile docs and LSP/API references from canonical schemas; reject undocumented/invented APIs.
- **COX-6.12** Ensure internal docs/prompts/tools/skills/plugins/commands/hooks/traces are absent from public package metadata.

### Phase 7 — Verification, app delivery and publication

- **COX-7.1** Build full Chromium E2E around the exact packed `.coenx4`.
- **COX-7.2** Add cross-browser smoke tests.
- **COX-7.3** Add real app/session artifact delivery and schema-validated agent event bridge E2E.
- **COX-7.4** Add screenshot, visual, audio, media, accessibility and input checks.
- **COX-7.5** Bind private verification evidence to source/package hashes and engine versions.
- **COX-7.6** Implement fail-closed lifecycle DRAFT → VERIFYING → TECHNICALLY_VERIFIED → VERIFIED/PUBLISHED after required technical/editorial gates.
- **COX-7.7** Test failure paths and atomic publication/rollback.

### Phase 8 — deferred

- **COX-8.1** Stabilize reusable prefabs/declarative custom behavior.
- **COX-8.2** Re-evaluate isolated WASM extensions only with a concrete requirement and measured benefit.
- **COX-8.3** Integrate advanced 3D rigid-body physics after 2D parity/resource gates.
- **COX-8.4** Evaluate soft bodies/cloth/fluids as separately scoped features.

### Phase 9 — performance, internal docs rollout and release

- **COX-9.1** Benchmark minimum/recommended/high-performance reference devices.
- **COX-9.2** Tune CPU/GPU/memory and input/render latency against measured bottlenecks.
- **COX-9.3** Complete in-app docs browser and built-in documentation context workflow.
- **COX-9.4** Complete internal agent setup packs, skills, plugins, commands and hooks; verify consistency.
- **COX-9.5** Run engineering-owned scripted/manual exploratory testing before user acceptance.
- **COX-9.6** Complete feature-flag rollout, rollback, compatibility and release checklist.

### Current checkpoint — 2026-12-15

- Phase 2 is DONE: COX-2.1–2.6 are checked; Box2D 3.3.0 via box2d3-wasm@7.0.1 is the selected Phase 5 adapter candidate. Keep its experimental/version-bound snapshot caveat.
- COX-3.1 is DONE: versioned schema/migration boundary contract.
- COX-3.2 is DONE as a model/resolver deliverable: recursive group/prefab types, bounded structural validation, scene/prefab resource scopes, group effect validation, typed bindings and deterministic detached expansion. Evidence: docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md.
- COX-3.3 is WIP and remains unchecked. Current schema includes constraint families, scene-local addresses, 2D/3D body/collider/joint declarations, SI unit scales, and private verification record validation/public-payload rejection. No physics/constraint runtime, persistent verification store, artifact attachment, or publication orchestration exists. Focused validation tests currently pass 18 tests / 31 assertions; typecheck, lint, Prettier and `git diff --check` pass. The full package test suite is NOT VERIFIED for this working tree. Details: `docs/plans/evidence/coenx-phase3-cox33-schema-validation-wip-2026-12-15.md`.
- COX-3.4 remains OPEN: CML and typed-builder parity.
- COX-3.5 remains OPEN: frozen-v1 migration and round-trip/losslessness tests.
- Do not claim Canvas/MP4/app runtime support for nested groups/prefabs. Those gates remain Phase 4/5.
- COX-3.2's committed checkpoint previously passed 191 tests / 696 assertions across 29 files. For the current COX-3.3 WIP, the three focused suites pass 18 tests / 31 assertions; typecheck, lint (0 errors, one existing `MOLECULES` warning), Prettier, and `git diff --check` pass. The current full-package suite is NOT VERIFIED: the attempted command was terminated and its log contains only Bun's startup banner. Do not transfer the COX-3.2 full-suite result to this working tree.
- Recovery snapshot: `/tmp/diveeoi-resume-backup-20261215-001016/`. The original index, tracked patch and 570 non-artifact untracked files were captured at the initial checkpoint; Phase 3.2 source is under `checkpoint-phase3-2/`; current COX-3.3 code/test files and Git metadata are under `checkpoint-cox33/` with all 23 SHA-256 entries verified. The 2.4 GB `artifacts/` runtime supplies were not copied.
- git status was inspected before editing; .git/index.lock is absent. Preserve artifacts/ and .audit-box2d6/ / .audit-box2d7/ as untracked research/runtime material; never stage them by wildcard.

## 6. Work completed in the current continuation

### COX-0.4.5 — schema/docs/LSP/skill/example reconciliation

Added:
- `packages/server/script/coenx-api-manifest.ts` — extracts actual server `Tool.define` IDs, descriptions and parameter schemas, compares them with `COENX_TOOLS`, and fails on missing/duplicate/unregistered entries.
- `docs/coenx-api-schema-manifest.json` — JSON Schema contracts + deterministic SHA-256 signatures for 11 server tools.
- `docs/coenx-api-lsp-manifest.json` — completion, hover and signature-help metadata tied to the same hashes.
- `docs/coenx-video-api-reference.generated.md` — readable generated API reference.
- `docs/coenx-api-usage-examples.generated.md` — schema-derived required-parameter templates, labelled non-executable and tied to matching schema hashes.
- `packages/server/test/tool/coenx-api-manifest.test.ts` — generation/determinism/hash/template checks.
- `packages/server/test/tool/coenx-video-inventory.test.ts` — static drift checks across Tool.define, COENX_TOOLS, active manual Tool.init list, DB registry/docs inventory and mirrored skills.
- Updated `docs/coenx-video.md` and both coenx-video skill copies with exact generation/reconciliation rules.

Important decision:
- A direct refactor making the runtime registry consume `COENX_TOOLS` was attempted and reverted because importing the aggregate array at registry construction caused a module-load stall. The runtime remains manual. The generator uses COENX_TOOLS as the expected inventory and tests prove it matches the active manual list. Do not retry that runtime change without understanding the import cycle.

Verified:
- `bun script/coenx-api-manifest.ts --check` passes: all four generated outputs are current.
- Focused tests pass: 8 tests, 0 failures, 156 assertions.
- Server `bun run typecheck` passes.

### Startup failure fix

Reproduced and fixed the synthetic InstanceRef startup exception at three call sites:
- `packages/server/src/setup/ctx7.ts`: use global config for process-wide Context7 tool discovery.
- `packages/server/src/mcp/index.ts`: defer workspace config read until the lazy InstanceState initializer runs with a real instance.
- `packages/server/src/ssh/index.ts`: use global config for the process-wide SSH listener.

Added `packages/server/test/setup/ctx7.test.ts` to prove global config is read exactly once and workspace config is not read at process startup.

### COX-0.5.12 packaged sandbox and artifact round trip — DONE

The packaged binary was launched under isolated XDG directories with loopback-only HTTP, SSH disabled and test-only Basic Auth. An OpenAI-compatible mock provider supplied the real `coenx_sandbox_exec` tool call; it rejects the first completion if the tool is absent from the advertised tool list. The accepted session prompt produced a completed tool part (`exitCode=0`, `timedOut=false`, 354 ms) and imported the artifact into the catalog.

- Packaged `/global/health`: HTTP 200, version `1.19.7`.
- Tool: `coenx_sandbox_exec`; Bubblewrap 0.11.1 and `prlimit` 2.41.3.
- Output: 29 bytes at `/artifacts/.../packaged-server-proof.txt`.
- Opaque ID: `art_1c1d039c-2f27-4dbd-84e7-ef8839a51997`.
- SHA-256: `914a122e8a76b02ffe9b295f15240d0e255f7d41aa8927bee3e47aba8a94dcd1`.
- Artifact-ID read: HTTP 200; decoded bytes and recomputed hash match.
- Second-session list: `[]`; cross-session read: HTTP 400 `BadRequest`.

The E2E run directory and request/session logs are retained at `/tmp/coenx-packaged-sandbox-e2e-20261213/`. Evidence: `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`.

### Phase 1 specifications completed

All Phase 1 items 1.1–1.8 are checked. The docs are specification deliverables, not claims that runtime features already exist.

- COX-1.4: `docs/plans/coenx-language-grammar-ast-v1.md` (COX-LANG-001), bounded language grammar/AST contract. The current parser is still a bounded literal-object parser, not a full TypeScript-like type checker.
- COX-1.5: `docs/plans/coenx-schema-abi-evolution-v1.md` (COX-SCHEMA-001), independent version axes, migration and runtime ABI compatibility.
- COX-1.6: `docs/plans/coenx-renderer-input-physics-contract-v1.md` (COX-RENDER-001), coordinate spaces, units, time, input ordering, capability states and fallback semantics.
- COX-1.7: `docs/plans/coenx-sandbox-threat-model-platform-contract-v1.md` (COX-SANDBOX-001), threat model, mounts, process lifecycle, quotas and platform/failure policy. It explicitly records that process-count enforcement is not implemented.
- COX-1.8: `docs/plans/coenx-agent-development-private-boundary-v1.md` (COX-AGENT-001), internal docs/agent architecture and public/private data contract.

The new specification paths are indexed in `docs/plans/INDEX.md`.

## 7. Verification commands and test caveats

Run from `packages/server`:

~~~bash
bun script/coenx-api-manifest.ts --check

bun --config=/tmp/coenx-test-no-preload.toml test --timeout 30000 --reporter=dots \
  test/tool/coenx-api-manifest.test.ts \
  test/tool/coenx-video-inventory.test.ts \
  test/setup/ctx7.test.ts

bun --config=/tmp/coenx-test-no-preload.toml test --timeout 30000 --reporter=dots \
  test/tool/coenx-sandbox-runtime.test.ts \
  test/tool/coenx-sandbox-output.test.ts \
  test/tool/coenx-sandbox-prototype.test.ts \
  test/server/artifact-api.test.ts

bun run typecheck
~~~

The temporary `/tmp/coenx-test-no-preload.toml` contains only `[test]` and is outside the repository. It disables the default global preload for these focused tests. With the normal preloader, one combined run passed the assertions but then hit an unnamed afterAll hook timeout while disposing AppRuntime. Do not misreport that as a failed Coenx assertion; also do not silently change the repo's preload to hide it.

To rebuild:
~~~bash
cd packages/server
DIVEEOI_REUSE_WEB_UI=1 bun run script/build.ts --single --skip-install
~~~

## 8. Known gaps and hazards

- Sandbox process-count ceiling remains unimplemented; target contract documents 64 processes/run and this remains a security/release blocker. It is separate from the now-passing packaged parity task.
- Sandbox process-count ceiling is not enforced; target contract documents 64 processes/run and this must stay a release blocker until implemented/tested.
- The current Coenx language parser is not the full planned compiler/type checker.
- Box2D 3.3 world snapshot image format is documented experimental. Never persist those bytes across engine versions; use deterministic input logs for durable replay and re-simulate after upgrades. Cross-platform hash verification remains open under Phase 7.
- Physics: Phase 2 selection is complete. Box2D 3.3.0 via exact wrapper pin `box2d3-wasm@7.0.1` is canonical for Phase 5 integration; Rapier 2D is the measured fallback. Box2D snapshots are experimental and must remain in-memory/version-bound; durable replay uses deterministic input logs. Cross-OS/architecture verification remains a Phase 7 gate.
- WebGL2 renderer, Canvas2D parity, full input bridge, deterministic physics adapter and replay are future phases, not complete features.
- The in-app internal docs browser/LSP full implementation and docs/agent setup packs are future Phase 6/9 work. The generated LSP manifest is metadata, not an active LSP implementation.
- Full Chromium/cross-browser app/session/artifact/viewer E2E is future Phase 7.
- Normal server test preloader has an AppRuntime afterAll timeout in this environment; isolate focused tests only when justified and report the exact config used.
- The host intermittently puts Bun/tsgo processes in uninterruptible disk sleep. Allow for this; do not kill/restart blindly or assume a stalled process is a code deadlock without checking process state.

## 9. Current execution order

1. Phase 0 and Phase 1 are closed. Keep their evidence and avoid reopening completed acceptance criteria without a regression.
2. Phase 2 is closed: Box2D 3.3.0 / wrapper 7.0.1 is selected as the canonical 2D engine for Phase 5 integration; Rapier 2D remains a tested fallback only.
3. COX-3.1 through COX-3.5 are complete and accepted; use the 2026-12-16 Phase 3 acceptance report and handoff as the current truth. Do not reopen Phase 3 without a concrete regression.
4. Phase 4 — Canvas-first runtime — is the next implementation phase. Keep the V2 authoring/schema boundary separate from the guarded V1 runtime projection; native V2 rendering/physics is not complete.
5. Preserve all v1 fixtures as permanent compatibility inputs. Keep Box2D snapshot bytes ephemeral and version-bound.
6. Keep the process-count ceiling (64 processes/run target) as a security/release blocker until implemented and adversarially tested. The packaged parity E2E does not prove it.
7. Preserve `artifacts/` as untracked runtime supplies. Do not add it to commits; its verified recovery archive is under `/var/tmp/diveeoi-recovery-20261213/`.
8. For each task, add fixtures/tests/evidence and update the tracker/worklog/context only after acceptance criteria pass. Never claim the entire project complete while Phases 4–7 and 9 remain open.

## 10. Handoff maintenance

Keep `context.md`, `docs/handoffs/coenx-phase3-composition-v2-handoff-2026-12-16.md`, the live tracker, `WORKLOG.md`, and HCM shared context synchronized after each substantial continuation. The dated handoff is the detailed operational entry point; this file is the compact, current index and task map.
