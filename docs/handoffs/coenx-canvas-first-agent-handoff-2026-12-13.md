# Coenx Canvas-first engineering handoff

**Date:** 2026-12-13 (Africa/Cairo)  
**Repository:** `/home/ababado/DiveeOI-ai-learning-update`  
**Branch:** `task/voice-browser-e2e`  
**Last source-code commit:** `b97e175` (`feat(coenx): add isolated physics engine benchmark matrix`)  
**Benchmark evidence commit:** `4955136`; subsequent context/handoff pointer refreshes are documentation-only.  
**Handoff status:** current as of the checks below; capture fresh Git/process state before continuing.  
**Compact context:** repository-root `context.md`  
**Execution ledger:** `docs/plans/coenx-canvas-first-interactive-simulation-TODO.md`

## 1. Start here

A new agent should read:
1. `context.md`
2. this handoff
3. `docs/plans/coenx-canvas-first-interactive-simulation-TODO.md`
4. `docs/plans/coenx-canvas-first-interactive-simulation-plan.md`
5. `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`
6. `docs/coenx-video.md`

Then run safe, read-only checks first:

~~~bash
cd /home/ababado/DiveeOI-ai-learning-update
git status --short --branch
git rev-parse HEAD
git diff --cached --name-status
git diff --stat
stat -c '%n %s %y' .git/index .git/index.lock 2>&1 || true
free -h
uptime
~~~

The user explicitly authorized a backup, stash, Git repair, verification and commits after this handoff was first written. That sequence is complete and documented below. For any new mutation, inspect fresh Git/process state and preserve `artifacts/` as untracked runtime supplies.

## 2. Product objective

Deliver an interactive Canvas-first simulation and educational-video system, not just a video exporter. The approved plan covers:
- restricted `.coenx.ts` source language, parser/type checker and versioned AST;
- composition schema v2, hierarchical groups and prefabs;
- one scene/evaluation model with Canvas2D fallback and WebGL2 acceleration;
- centralized input/focus/hit-testing and accessibility bridges;
- deterministic rigid-body physics, fixed-step simulation, snapshots, replay and browser/MP4 parity;
- isolated command execution with session-scoped virtual filesystems;
- opaque session artifact IDs and private verification records;
- internal docs, LSP, skills, tools and developer-agent workflows;
- full artifact/browser/app E2E, fail-closed verification and publication lifecycle.

S01–S20 in the plan are approved. The task tracker is the authoritative execution status. A spec task being checked does not mean its runtime implementation is complete.

## 3. Important architecture rules

### Normal files vs Coenx artifacts
- Ordinary FileApi and filesystem tools stay path-based.
- Generated Coenx outputs are catalogued by opaque artifact IDs.
- Coenx artifact APIs must check session ownership on every list/read/delete/upload.
- Never cross-resolve an ordinary path and an artifact ID.
- The viewer may consume catalog-backed Coenx artifacts; ordinary editor/file flows remain unchanged.

### Sandbox
- Required mounts: `/workspace` (read-only), `/inputs` (read-only), `/docs` (read-only), `/artifacts` (bounded writable tmpfs), `/tmp` (private bounded tmpfs).
- Fail closed if Bubblewrap/namespace/mount policy cannot be enforced.
- Do not fall back to the host shell or a weaker custom sandbox.
- Output bytes must be checked, hashed and imported into the session artifact catalog.
- Do not expose host paths, user home, environment secrets, devices, network, sibling sessions or internal storage paths.
- A per-run process-count ceiling is not currently enforced; the security spec sets 64 processes/run as a required target and explicitly leaves implementation open.

### Public/private package boundary
Public `.coenx4` metadata is allowlisted and limited to playback/validation needs. Keep prompts, system messages, agent profiles, skills, tool internals, user/session IDs, absolute paths, auth material, raw command outputs, private verification traces, internal docs and storage keys private.

### Registry boundaries
There are two active Coenx tool registration surfaces:
- DB session-runner built-ins: capabilities, validate, inspect, reference, preview, export, pack, validate_container and lesson.
- Server-agent tool surface: capabilities, validate, export, pack, lesson, make_audio, check_frame, check_video, check_audio, verify and sandbox_exec.

The shared tool names do not imply shared schemas or identical implementation. Do not tell a server agent to call a DB-only tool or vice versa.

The server runtime still uses a manual `Tool.init` list. `COENX_TOOLS` is the expected server-agent inventory used by metadata generation. A test compares the aggregate inventory to the live manual list. Directly making the runtime registry consume `COENX_TOOLS` was attempted and reverted after module initialization stalled. Do not repeat that refactor without first resolving the import graph.

## 4. Phase/task status

There are 101 stable COX subtasks:
- 51 checked;
- 46 open;
- 4 intentionally deferred.

Phase 0: 40 checked, 0 open (DONE).  
Phase 1: 8 checked, 0 open (DONE as specification deliverables).  
Phase 2: 3 checked, 3 open (IN_PROGRESS).  
Phases 3–7 and 9 remain open. Phase 8 contains four intentionally deferred extension/advanced-3D tasks.

### COX-0.5.12 — packaged sandbox/artifact parity — PASS

The compiled packaged Linux binary has been exercised through its actual agent/session path using a local OpenAI-compatible mock provider. The provider issued a real `coenx_sandbox_exec` call; the packaged process executed it inside Bubblewrap and imported the output into the session artifact catalog.

- Authenticated health: HTTP 200, version `1.19.7`.
- Tool part: completed, exit code 0, not timed out, 354 ms.
- Artifact ID: `art_1c1d039c-2f27-4dbd-84e7-ef8839a51997`.
- Virtual path: `/artifacts/c63b69d1-9662-4a01-ad28-d9bed9507fe4/packaged-server-proof.txt`.
- Size: 29 bytes; SHA-256 `914a122e8a76b02ffe9b295f15240d0e255f7d41aa8927bee3e47aba8a94dcd1`.
- Artifact API read returned HTTP 200 and exact bytes/hash.
- A second session listed zero artifacts and received HTTP 400 `BadRequest` when attempting to read the first session's artifact.

Full evidence, packaged binary hash/build ID, and request/session proof: `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`. Phase 0 is closed. The sandbox process-count ceiling remains a separate unimplemented security/release blocker (design target: 64 processes/run); do not imply it passed this E2E.

### Remaining Phase 2–9 tasks

- Phase 2: COX-2.1–2.3 DONE. The shared eight-fixture corpus was benchmarked against current custom, Rapier 2D WASM, Box2D 3.1 WASM and Rapier 3D WASM using four isolated order-rotated rounds, with module/WASM initialization, package/runtime asset bytes, step percentiles, memory observations, checkpoint capture and snapshot restore measurements. Box2D 3.1 led this host's 2D timing matrix but its pinned WASM wrapper does not expose the core native snapshot API; Rapier 2D/3D native snapshot restore hashes passed. Evidence: `docs/plans/evidence/coenx-phase2-physics-benchmark-2026-12-14.md`. Open COX-2.4–2.6: browser/Bun/packaged-browser/MP4 parity, dependency/license/determinism/upgrade review, then canonical 2D selection.
- Phase 3: COX-3.1 through COX-3.5 — schema migration v1, hierarchy/prefabs, constraints/physics/verification metadata, shared CML/builder output, legacy fixture migrations.
- Phase 4: COX-4.1 through COX-4.7 — WebGL2 default, complete Canvas2D fallback, all visuals in one visible canvas, centralized input/focus routing, semantic/text bridges, hit testing/coordinate mapping/latency, shader cache/context-loss/resource governor/parity tests.
- Phase 5: COX-5.1 through COX-5.6 — canonical physics adapter, fixed 60 Hz stepping/event order, input log/snapshots/seek/replay hashes, scene mapping, overload policy and browser/MP4 deterministic parity.
- Phase 6: COX-6.1 through COX-6.12 — storyboard/test intent, full restricted parser/type checker/AST lowering, active LSP, internal docs browser, Coenx/Motion/DiveeOI docs, agent bootstrap, skill packs, plugin/tool/slash command/hook contracts, generated docs/LSP reconciliation, public/private enforcement.
- Phase 7: COX-7.1 through COX-7.7 — Chromium exact-package E2E, cross-browser smoke, real app/session/artifact/event bridge E2E, visual/audio/accessibility/input QA, private evidence hashes, lifecycle gates and atomic publication/rollback.
- Phase 8 (deferred): COX-8.1 through COX-8.4 — reusable prefabs/behavior, conditional WASM extension revisit, advanced 3D physics after 2D parity, separately scoped soft bodies/cloth/fluids.
- Phase 9: COX-9.1 through COX-9.6 — reference-device benchmarks, performance tuning, in-app docs workflow, internal agent setup/skills/plugins/commands/hooks, exploratory QA and release rollout/rollback.

## 5. Completed work during this continuation

### COX-0.4.5 — generated API/docs/LSP/example reconciliation

Added:
- `packages/server/script/coenx-api-manifest.ts`
- `docs/coenx-api-schema-manifest.json`
- `docs/coenx-api-lsp-manifest.json`
- `docs/coenx-video-api-reference.generated.md`
- `docs/coenx-api-usage-examples.generated.md`
- `packages/server/test/tool/coenx-api-manifest.test.ts`
- `packages/server/test/tool/coenx-video-inventory.test.ts`

The generator:
1. Parses server `Tool.define` IDs, descriptions and schema exports from actual TypeScript source.
2. Checks the source declarations against `COENX_TOOLS`, including sandbox_exec.
3. Produces deterministic JSON Schemas and SHA-256 signatures.
4. Produces LSP completion, hover and signature data tied to the same schema hash.
5. Produces the readable API reference and non-executable required-parameter templates.
6. Supports `--check` and fails on stale generated files or unresolved/duplicate/unregistered tool definitions.

Drift tests compare `Tool.define`, `COENX_TOOLS`, the manual server runtime `Tool.init` list, DB session-runner inventory, docs inventory, skill copies, schema hashes, LSP metadata and usage template required parameters.

The docs and both workspace/bundled skill copies now explain this contract. The copies are byte-identical.

**COX-0.4.5 is checked.** It is a docs/metadata reconciliation deliverable, not an active LSP server implementation.

### Server boot failure

Three early process-scope config reads required workspace `InstanceRef` before one could exist:
- Context7 tool discovery in `packages/server/src/setup/ctx7.ts`;
- eager MCP config read in `packages/server/src/mcp/index.ts`;
- process-wide SSH listener in `packages/server/src/ssh/index.ts`.

Fix:
- Context7 reads global config.
- MCP reads workspace config only inside its lazy InstanceState initializer.
- SSH listener reads global config.

Regression test: `packages/server/test/setup/ctx7.test.ts`.

### COX-1.5 through COX-1.8 specs

The following design documents were authored, indexed and marked complete as specification tasks only:
- COX-1.5: `docs/plans/coenx-schema-abi-evolution-v1.md` — schema/ABI version axes, compatibility rules, deterministic migration policy and conformance fixtures.
- COX-1.6: `docs/plans/coenx-renderer-input-physics-contract-v1.md` — coordinate spaces, units, time/input order, renderer capability vocabulary and physics contract.
- COX-1.7: `docs/plans/coenx-sandbox-threat-model-platform-contract-v1.md` — threats, mounts, process lifecycle, quotas, platform policy and failure rules.
- COX-1.8: `docs/plans/coenx-agent-development-private-boundary-v1.md` — internal agent-doc/source graph, role boundaries, generated outputs and public/private data boundary.

COX-1.4 is documented separately in `docs/plans/coenx-language-grammar-ast-v1.md`. These documents do not claim the parser, migration, renderer, physics or LSP implementation is done.

## 6. Exact verification results

Commands below are run from `packages/server`.

### Generated metadata + regression tests

~~~bash
bun script/coenx-api-manifest.ts --check
bun --config=/tmp/coenx-test-no-preload.toml test --timeout 30000 --reporter=dots \
  test/tool/coenx-api-manifest.test.ts \
  test/tool/coenx-video-inventory.test.ts \
  test/setup/ctx7.test.ts
~~~

Result:
- manifest check: PASS, all four outputs up to date;
- 8 tests passed, 0 failed;
- 156 assertions.

### Sandbox/artifact tests

~~~bash
bun --config=/tmp/coenx-test-no-preload.toml test --timeout 30000 --reporter=dots \
  test/tool/coenx-sandbox-runtime.test.ts \
  test/tool/coenx-sandbox-output.test.ts \
  test/tool/coenx-sandbox-prototype.test.ts \
  test/server/artifact-api.test.ts
~~~

Result: 9 tests passed, 0 failed, 65 assertions.

### Typecheck

~~~bash
bun run typecheck
~~~

Result: PASS (`tsgo --noEmit`), including the fixed new Context7 regression test and generator/test code.

### Packaged build and startup

~~~bash
DIVEEOI_REUSE_WEB_UI=1 bun run script/build.ts --single --skip-install
~~~

Result: PASS. Binary at `dist/@diveeoi/server-linux-x64/bin/diveeoi`, ELF x86-64, 190,671,024 bytes at the last stat.

Bun dev and packaged binary were separately started with isolated XDG directories, SSH disabled and test-only Basic Auth. Authenticated `GET /global/health` returned HTTP 200 and `{"healthy":true,"version":"local"}` for both.

Full command details and evidence boundaries are in `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`.

### Test preloader caveat

A normal configured Bun test run passed the Coenx assertions but then timed out an unnamed global afterAll hook while disposing `AppRuntime`. Focused tests were run with the temporary `/tmp/coenx-test-no-preload.toml` config (content: `[test]`) to omit the unrelated global preloader/teardown. Those runs exited 0 and reported all test assertions. Do not change the repository preloader just to hide the timeout; investigate AppRuntime teardown separately if it becomes relevant.

## 7. Current Git recovery and safety state

The user explicitly authorized backup, stash, Git repair, verification and commits on 2026-12-13. The sequence is complete.

### Commits (all authored by Abdou)

- `37abd9d` — `feat(coenx): checkpoint canvas pipeline and sandbox contracts`
- `d4328c3` — `feat(voice): harden native gateway and conversation turns`
- `a0a637f` — `fix(runtime): harden workspace services and resource controls`
- `c730089` — `chore(deps): remove superseded patch files`
- `674f26f` — `docs(coenx): close packaged parity and hand off phase two`
- `5633b36` — `test(coenx): add deterministic physics fixture corpus`
- `ec8ee49` — `docs(coenx): record phase two fixture milestone`
- `b97e175` — `feat(coenx): add isolated physics engine benchmark matrix`
- `4955136` — `docs(coenx): record phase two physics benchmark findings`

Later context/handoff pointer-refresh commits are documentation-only and do not change the committed implementation.

### Current Git status

- Branch: `task/voice-browser-e2e`; run `git rev-parse HEAD` for the exact current tip. The latest source-code commit is `b97e175`; benchmark evidence is `4955136`.
- No staged paths and no tracked unstaged differences.
- The only worktree status entry is `?? artifacts/`, a 2.4 GB runtime-supplies directory. It was deliberately not staged or deleted.
- No active `.git/index.lock` exists. The old zero-byte lock is preserved as `.git/index.lock.stale-backup-2026-12-13` inside `.git`.
- A usable normalized checkpoint exists at `stash@{0}`; `git stash show` works and replay with `--index` was verified in an isolated clone.
- The initially malformed stash was preserved at `refs/archive/pre-git-repair-invalid-stash` outside the normal stash stack.
- `git fsck --full --no-reflogs` exits 0. It reports dangling historical objects only; no missing/corrupt objects were found.

### Recovery snapshots

- Original state: `/tmp/diveeoi-recovery-20261213/`. Its raw `git-metadata.tar.gz`, exact index, tracked patch, untracked archive, porcelain snapshot and restore instructions are SHA-256 verified. An isolated reconstruction matched original porcelain-v2 status byte-for-byte.
- Runtime supplies: `/var/tmp/diveeoi-recovery-20261213/artifacts.tar.zst`, checksum verified. The source `artifacts/` directory remains intact.
- Final committed state: `/var/tmp/diveeoi-recovery-20261213/final-state/`, with raw Git metadata, index, bundle, HEAD, status and SHA-256 manifest verified. The earlier `post-commit/` directory is a prior checkpoint.

Use the raw `.git` archive as authoritative: this repository is shallow, and a bundle-only clone does not preserve the required shallow boundary by itself. Restore details are in `/tmp/diveeoi-recovery-20261213/RESTORE.md`.

## 8. Known blockers and implementation gaps

- **Sandbox process limits:** a dedicated process-count ceiling is not enforced. The threat model requires a 64-process/run target; keep this a security/release blocker until implemented and adversarially tested.
- **Language:** the current parser remains a bounded literal-object parser, not the full planned `.coenx.ts` compiler/type checker.
- **LSP:** generated completion/hover/signature metadata exists; active LSP integration, diagnostics, references, symbols and code actions remain open.
- **Canvas/WebGL2:** Canvas-first runtime, semantic/input bridge, Canvas2D parity and WebGL2 are future-phase work, not complete features.
- **Physics:** COX-2.2/2.3 benchmarks are complete; no canonical engine has been selected. Box2D 3.1 was fastest across this host's 2D fixture timings and has the smallest measured WASM payload, but wrapper 4.2.0 does not bind Box2D core snapshots. Rapier 2D has working native snapshot restore and smaller 2D complexity than Rapier 3D. COX-2.4 browser/MP4 parity and COX-2.5 dependency/upgrade review are required before deciding.
- **Browser/app E2E:** full Chromium/cross-browser app/session/artifact/viewer E2E remains Phase 7 work.
- **Test preloader:** normal server preloader has an AppRuntime afterAll timeout in this environment; focused tests may use the documented temporary config, reporting that exact setup.
- **Resource pressure:** the host is memory/IO sensitive; inspect process state before assuming a stalled Bun/tsgo build is a code deadlock.

## 9. Recommended next execution

1. COX-2.1–2.3 are complete. Start COX-2.4 with browser/Bun/packaged-browser/MP4 parity over the checked-in fixture corpus. Keep candidate engines isolated under `packages/coenx-video/benchmarks/physics/`; do not add them to production runtime dependencies before COX-2.5 dependency review and the COX-2.6 selection decision.
2. Implement COX-2.4 browser/Bun/packaged-browser/MP4 parity over the same fixture corpus. Capture exact step hashes, artifact identity and timing parity; distinguish the MP4 bake path from real-time rendering.
3. Complete COX-2.5 dependency/license/determinism/upgrade review before COX-2.6 selects one canonical 2D adapter. Record measured rejections; do not choose by reputation alone.
4. Keep the 64-process/run sandbox ceiling visible as a separate security/release blocker.
5. Preserve `artifacts/` as untracked supplies. Do not add it to commits; the verified archive exists under `/var/tmp/diveeoi-recovery-20261213/`.
6. Keep tracker, worklog, context and evidence synchronized after each acceptance gate. Phases 3–7 and 9 are not complete; Phase 8 remains deferred.
