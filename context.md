# Live context: Coenx Canvas-first interactive simulation

**Last reconciled:** 2026-12-13, Africa/Cairo.  
**Purpose:** authoritative continuation context for any AI agent resuming this work.  
**Current handoff:** `docs/handoffs/coenx-canvas-first-agent-handoff-2026-12-13.md`  
**Latest evidence:** `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`  
**Source conversation:** `6b1cb9fa-b880-83ea-adf3-9bd51ebdc0e9`, titled “Reformat Chat Archive”.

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

The 2026-12-13 handoff contains the detailed current snapshot, test commands, implementation decisions and next actions.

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
11. Do not modify the staged index unless the user explicitly authorizes it. In particular, do not remove `.git/index.lock`.

## 4. Repository and environment snapshot

- Repository: `/home/ababado/DiveeOI-ai-learning-update`
- Branch: `task/voice-browser-e2e`
- HEAD: `4e44bdc35eebf1fbcdeaefc1b78f9258eeca9e53`
- Environment during this continuation: Ubuntu 26.04.1 LTS, Bun 1.4.5, server TypeScript check via `tsgo --noEmit`.
- Host RAM: 7 GiB total; check `free -h` and `uptime` before resource-intensive work.
- Packaged server build output: `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi` (ELF x86-64, 190,671,024 bytes at the last check).

### Git preservation warning

The worktree was already heavily modified before this continuation. At the latest snapshot:
- 288 porcelain rows were reported: 9 `MM`, 151 unstaged modifications, 21 staged deletions, 2 unstaged deletions, and 105 untracked paths.
- 30 tracked paths have staged changes (9 staged modifications + 21 staged deletions); 162 tracked paths have unstaged changes (9 `MM` + 151 modifications + 2 deletions).
- `.git/index` is 858,221 bytes with a timestamp of 2026-12-08 15:04:24 +0200.
- `.git/index.lock` exists as a zero-byte file with timestamp 2026-12-08 17:34:39 +0200.
- Staged deletions include historical Coenx Phase 0 evidence, artifact catalog files/migration/tests, app viewer test, and server Coenx helper/test files.
- The working tree has recreated some paths whose staged index entries are deletions. In particular, `packages/server/test/tool/coenx-video-inventory.test.ts` is staged deleted but exists as an untracked working-tree file. Do not reconcile this mismatch by staging or restoring anything unless asked.
- `context.md`, the execution tracker, generated manifests, new specs and several tests are currently untracked in the worktree.

Always capture a fresh `git status --short --branch`, `git diff --cached --name-status`, `git diff --stat`, and index/index.lock state before changing files. Never infer that staged deletions are accidental.

## 5. Current tracker status

The tracker has 101 subtasks:

| Area | Checked | Open | Deferred |
|---|---:|---:|---:|
| Phase 0 — existing work and infrastructure | 39 | 1 | 0 |
| Phase 1 — approved contracts/specs | 8 | 0 | 0 |
| Phase 2 — physics selection spike | 0 | 6 | 0 |
| Phase 3 — schema and scene graph v2 | 0 | 5 | 0 |
| Phase 4 — Canvas-first runtime | 0 | 7 | 0 |
| Phase 5 — physics integration/replay | 0 | 6 | 0 |
| Phase 6 — agent language/docs/LSP | 0 | 12 | 0 |
| Phase 7 — verification and publication | 0 | 7 | 0 |
| Phase 8 — deferred extension/3D scope | 0 | 0 | 4 |
| Phase 9 — performance/docs rollout/release | 0 | 6 | 0 |
| **Total** | **47** | **50** | **4** |

The four Phase 8 items are deliberately deferred, not forgotten. Phase 0 still has one open gate: packaged sandbox/artifact end-to-end parity through the compiled server process.

### Remaining Phase 0 task

- **COX-0.5.12** — Run the same sandbox/artifact checks through Bun development and the compiled server. Build and authenticated health startup now pass on both. Sandbox runtime/output/prototype and artifact API tests pass on Bun. The compiled server has not yet been driven through the same sandbox tool + artifact-ID round trip; keep this task open until that evidence exists.

### Phase 2 — Physics selection spike

- **COX-2.1** Build reproducible fixtures for body counts, collision-heavy scenes, joints, snapshots and deterministic replay.
- **COX-2.2** Benchmark current solver, Rapier 2D WASM, Box2D 3.1 WASM and Rapier 3D WASM.
- **COX-2.3** Measure cold start, bundle size, memory, p50/p95/p99 step latency and snapshot/replay overhead.
- **COX-2.4** Compare browser, Bun, packaged browser and MP4 bake parity.
- **COX-2.5** Verify dependency health, licensing, deterministic guarantees and upgrade policy.
- **COX-2.6** Select one canonical 2D engine adapter or record measured rejection reasons.

### Phase 3 — Core schema and scene graph v2

- **COX-3.1** Design versioned schema migration from composition v1.
- **COX-3.2** Add hierarchical groups and reusable prefabs/components.
- **COX-3.3** Add constraints, physics bodies/colliders/joints and verification metadata.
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

### COX-0.5.12 packaged build progress

Verified:
- Bun development server boots and authenticated `/global/health` returns HTTP 200 with `healthy:true`.
- Full packaged Linux server build succeeds using `DIVEEOI_REUSE_WEB_UI=1 bun run script/build.ts --single --skip-install`.
- Packaged binary boots with isolated XDG dirs/auth and returns the same authenticated 200 health response. No missing-InstanceRef failure in either startup log.
- Sandbox runtime/output/prototype and artifact API tests on the Bun package pass: 9 tests, 0 failures, 65 assertions.

Still open:
- Run the same actual sandbox command + artifact-ID round trip through the compiled packaged server process. Health-only startup does not close COX-0.5.12.

Evidence: `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`.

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

- COX-0.5.12 packaged sandbox/artifact invocation remains open.
- Sandbox process-count ceiling is not enforced; target contract documents 64 processes/run and this must stay a release blocker until implemented/tested.
- The current Coenx language parser is not the full planned compiler/type checker.
- WebGL2 renderer, Canvas2D parity, full input bridge, deterministic physics adapter and replay are future phases, not complete features.
- The in-app internal docs browser/LSP full implementation and docs/agent setup packs are future Phase 6/9 work. The generated LSP manifest is metadata, not an active LSP implementation.
- Full Chromium/cross-browser app/session/artifact/viewer E2E is future Phase 7.
- Normal server test preloader has an AppRuntime afterAll timeout in this environment; isolate focused tests only when justified and report the exact config used.
- The host intermittently puts Bun/tsgo processes in uninterruptible disk sleep. Allow for this; do not kill/restart blindly or assume a stalled process is a code deadlock without checking process state.

## 9. Recommended next actions

1. Start by reading this file and the 2026-12-13 handoff. Then inspect `git status --short --branch`, `git diff --cached --name-status`, memory/process pressure and index/index.lock state.
2. Preserve the staged/unstaged Git state exactly. Do not stage, commit, reset, clean, stash or delete the index lock.
3. Complete COX-0.5.12 by driving the real sandbox tool through the packaged server and proving artifact-ID output/list/read ownership end-to-end. If the route cannot be exercised safely, leave it open with exact missing proof.
4. Once Phase 0 exits, begin Phase 2. Build reproducible physics fixtures first, then benchmark current solver, Rapier 2D, Box2D 3.1 and Rapier 3D under the approved resource policy. Do not select an engine from reputation or documentation alone.
5. For every implementation task, create focused tests/evidence and update the tracker/worklog/context only after acceptance criteria pass.
6. Never claim the full project is complete while Phases 2–7 and 9 remain open.

## 10. Handoff maintenance

Keep `context.md`, `docs/handoffs/coenx-canvas-first-agent-handoff-2026-12-13.md`, the live tracker and `WORKLOG.md` synchronized after each substantial continuation. The handoff is the detailed operational entry point; this file is the compact, current index and task map.
