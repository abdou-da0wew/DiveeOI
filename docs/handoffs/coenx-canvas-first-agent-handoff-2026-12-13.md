# Coenx Canvas-first engineering handoff

**Date:** 2026-12-13 (Africa/Cairo)  
**Repository:** `/home/ababado/DiveeOI-ai-learning-update`  
**Branch:** `task/voice-browser-e2e`  
**HEAD at reconciliation:** `4e44bdc35eebf1fbcdeaefc1b78f9258eeca9e53`  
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

Do not start by staging, committing, resetting, cleaning, stashing, checking out, deleting files, or repairing the Git index. The index already contains important user changes and staged deletions.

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
- 47 checked;
- 50 open;
- 4 intentionally deferred.

Phase 0: 39 checked, 1 open.  
Phase 1: 8 checked, 0 open.  
Phases 2–7 and 9 are implementation work still open.  
Phase 8 contains four deferred extension/advanced-3D tasks.

### Sole remaining Phase 0 task

**COX-0.5.12 — packaged server parity.**

Completed during this continuation:
- full packaged Linux server build succeeded;
- Bun development server boots and authenticated `/global/health` returns 200 / `healthy:true`;
- packaged `diveeoi` binary boots under the same isolated XDG/auth conditions and returns 200 / `healthy:true`;
- no synthetic missing-`InstanceRef` startup exception remains in either tested startup log;
- sandbox runtime/output/prototype + artifact API tests pass on the Bun package.

Still missing:
- run the actual sandbox tool and prove output import/list/read by artifact ID through the compiled packaged server process. Health-only startup does not prove this end-to-end route.

This item stays open until that round trip is exercised and its result is recorded.

### Remaining Phase 2–9 tasks

- Phase 2: COX-2.1 through COX-2.6 — reproducible fixtures, benchmark current/Rapier2D/Box2D3.1/Rapier3D, measure cold start/bundle/memory/p50-p99/snapshot costs, compare browser/Bun/packaged browser/MP4, verify dependency/license/determinism policy, then select one canonical 2D engine.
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

## 7. Current Git safety state

The latest exact snapshot reported 288 porcelain rows:
- 9 MM;
- 151 unstaged modifications;
- 21 staged deletions;
- 2 unstaged deletions;
- 105 untracked paths.

There are 30 tracked staged paths (9 staged modifications + 21 staged deletions) and 162 tracked paths with unstaged changes (9 MM + 151 modifications + 2 deletions). The MM entries are counted in both staged and unstaged totals.

The index has staged changes unrelated to this work, including staged deletions of:
- historical Phase 0 evidence files;
- the app Coenx interactive panel test;
- DB artifact store/schema migration files and tests;
- server Coenx path/verification helpers and associated tests.

The staged index entry for `packages/server/test/tool/coenx-video-inventory.test.ts` is a deletion, while the working tree now contains our replacement test as an untracked file. This mismatch is intentional in the current state and must not be silently resolved.

A zero-byte `.git/index.lock` dated 2026-12-08 exists. It was not removed. Do not remove it, rewrite the index or stage/commit our files as “cleanup”.

`context.md`, the new specs, new evidence, generated manifests, new tests and the tracker are currently untracked or otherwise part of the pre-existing dirty state. Re-check exact status before touching anything.

## 8. Known blockers and implementation gaps

- **COX-0.5.12:** compiled server sandbox tool + artifact-ID round trip is not yet proven; health-only startup is insufficient.
- **Sandbox process limits:** no dedicated process-count ceiling is currently enforced. The security spec sets 64 processes/run as a target. Keep the release blocker visible.
- **Language:** current parser remains a bounded literal-object parser, not the full planned `.coenx.ts` compiler/type checker.
- **LSP:** generated completion/hover/signature metadata exists; active LSP integration, diagnostics, references, symbols and code actions are still open.
- **Canvas/WebGL2:** Canvas-first runtime, semantic input bridges, backend parity and context recovery are still future Phase 4.
- **Physics:** full canonical 2D adapter, replay and deterministic browser/MP4 parity are future Phases 2/5.
- **Browser/app E2E:** full exact-package Chromium/cross-browser/app/session/artifact/viewer bridge tests are future Phase 7.
- **Internal docs/agent system:** docs browser, role bootstrap, full skill packs and release automation are still Phase 6/9.
- **Test harness:** default global AppRuntime afterAll teardown timed out in one combined run; focused test runs use a temporary config to isolate that known issue.
- **Host IO:** Bun/tsgo may enter uninterruptible disk sleep during load. Check `ps` state/wchan and wait for completion rather than repeatedly starting duplicate work.

## 9. Recommended next execution

1. Preserve and freshly snapshot Git/process state.
2. Re-read `COX-0.5.12` and inspect the server/session/tool routes necessary to invoke `coenx_sandbox_exec` through the compiled server.
3. Use an isolated local project/session and an authenticated client; prove that output written under `/artifacts` is registered, returned by opaque artifact ID, listed and read only within the same session. Verify cross-session denial and hashes. Do not expose test credentials.
4. Record the actual compiled-server round trip. Only then close COX-0.5.12 and Phase 0.
5. Start Phase 2 with reproducible benchmarks/fixtures before selecting an engine.
6. Keep each change task-scoped, tested and evidenced; update tracker, WORKLOG, context and handoff in the same continuation.
7. Never mark the whole project completed while Phases 2–7 and 9 remain open.

## 10. Working style expected of the next agent

- Inspect source before modifying. Use docs as intent and source/tests as truth.
- Read the task's relevant package AGENTS.md/README before touching a subsystem.
- Use Bun scripts and the repository's existing lint/typecheck conventions.
- Preserve unrelated files and keep each change small enough to verify.
- Do not replace one active registry with another without proving runtime dependencies.
- Do not overclaim specs as implementation.
- Report exact tests, assertion counts, commands and known failures.
- Leave all Git staging/commit decisions to the user unless explicitly authorized.
