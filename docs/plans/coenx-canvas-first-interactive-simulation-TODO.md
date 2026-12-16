# Coenx Canvas-First Interactive Simulation — Execution TODO

**Plan:** coenx-canvas-first-interactive-simulation-plan.md  
**Authorization:** Explicitly granted by the user on 2026-12-12 after approval of S01–S20.  
**Current phase:** Phase 4 — Canvas-first runtime.
**Overall status:** ACTIVE.
**Last updated:** 2026-12-16 (Africa/Cairo).

This is the execution tracker for the approved plan. It is hierarchical: a parent is not complete while any child is open. Every completed implementation task needs test or inspection evidence, and every artifact-producing task records the exact output path/hash where practical.

## Operating rules

1. Preserve all pre-existing worktree changes. Never reset, clean, stash, overwrite, or tidy up user changes without explicit approval.
2. Keep the existing renderer roadmap. This plan and tracker supplement it; they do not replace it.
3. Use stable task IDs. A task may be split into child tasks, but its ID and history remain.
4. Mark work DONE only when its acceptance criteria have evidence. A passing typecheck is not proof of browser behavior; a successful renderer call is not proof that the app can read the artifact.
5. Every generated media/file output must resolve through the session artifact system. Never expose BunFS, temp host paths, absolute home paths, or private engine paths to the agent.
6. The filesystem sandbox must fail closed. If OS isolation is unavailable, arbitrary shell execution is unavailable; do not fall back to the host shell.
7. Documentation, prompts, skills, plugins, commands, hooks, internal verification traces, and agent profiles remain internal to DiveeOI. None are copied into public .coenx4 metadata.
8. Keep heavy builds/typechecks within the repository's documented resource-aware execution policy. Do not saturate this laptop merely to produce a green check.
9. Run scripted tests and engineering-owned manual exploratory tests before requesting user acceptance testing.
10. Do not describe estimates, historical measurements, or synthetic fixtures as current production guarantees.

## Status legend

- TODO: not started.
- IN_PROGRESS: active work with a named next action.
- BLOCKED: cannot proceed; blocker and owner are recorded.
- DONE: acceptance criteria met and evidence linked.
- DEFERRED: intentionally postponed by the approved plan.

---

## Phase 0 — Baseline freeze and reconciliation

**Phase status:** DONE  
**Exit condition:** baseline is recorded; no existing work was overwritten; verifier false-positive is fixed; canonical tool/docs truth is reconciled; sandboxed workspace storage and direct app preview work end-to-end without BunFS leakage.

### COX-0.1 — Preserve and inventory the existing worktree

**Status:** DONE

- [x] COX-0.1.1 Record current branch, HEAD, tracked modifications, untracked files, and relevant diffs.
- [x] COX-0.1.2 Classify every pre-existing dirty path as protected and record ownership as unconfirmed wherever Git cannot prove it; publish the complete path/status/hash manifest. Do not infer authorship.
- [x] COX-0.1.3 Compare the existing renderer roadmap with this approved plan; record overlap and conflicts without replacing the old roadmap.
- [x] COX-0.1.4 Record current package scripts, native sidecar test-build state, and test baseline with timestamps.
- [x] COX-0.1.5 Establish a safe change boundary for the first implementation slice.

**Evidence:** docs/plans/evidence/coenx-phase0-git-status-2026-12-12.txt, docs/plans/evidence/coenx-phase0-protected-paths-2026-12-12.json, docs/plans/evidence/coenx-phase0-preservation-reconciliation-2026-12-12.md, and baseline report.

### COX-0.2 — Reproduce and record the baseline

**Status:** DONE

- [x] COX-0.2.1 Run the Coenx package test suite under the approved resource policy.
- [x] COX-0.2.2 Run TypeScript typecheck under the approved resource policy. Coenx, server, and app `bun run typecheck` all pass using configured `tsgo`; the TypeScript 5.8.2 fallback also passes for Coenx.
- [x] COX-0.2.3 Run native Rust tests and lint checks if the native package is modified. Current native tests: 16 passed; Rust fmt passed; package Oxlint has one existing warning.
- [x] COX-0.2.4 Run the existing packed .coenx4 browser proof and the app-side viewer smoke test. Browser reader 2/2; interactive Canvas/SVG runtime 2/2; app viewer smoke 1/1. The SDK file response is mocked; live endpoint E2E remains COX-0.6.
- [x] COX-0.2.5 Separate current results from historical results. Current exact-worktree Coenx package suite: 169 passed; historical native/typecheck results remain labelled historical.

**Evidence:** timestamped command logs, test counts, browser screenshots/traces, artifact hashes.

### COX-0.3 — Fix the verifier false-positive

**Status:** DONE

- [x] COX-0.3.1 Trace the exact verifier path that can report success for an invalid or incomplete artifact.
- [x] COX-0.3.2 Write a failing regression test before changing implementation; preserve the real invalid-container regression.
- [x] COX-0.3.3 Correct the verifier to fail closed and bind results to the exact artifact/source hash. Validation uses an immutable byte snapshot and returns archive + composition SHA-256.
- [x] COX-0.3.4 Add negative fixtures for missing files, invalid schema, missing player runtime, missing media, CRC/decompression-corrupted assets, and changed source hashes.
- [x] COX-0.3.5 Prove that a draft/preview cannot become VERIFIED without every required gate. Eight explicit gates are required; five not yet wired keep valid packages at VERIFYING, and the app labels immediate preview DRAFT.

**Evidence:** docs/plans/evidence/coenx-phase0-verifier-browser-proof-2026-12-12.md; 16 verifier/path regression tests, 34 assertions; exact archive/source hash assertions.

### COX-0.4 — Canonical tools, docs, skills, and capability registry

**Status:** DONE

- [x] COX-0.4.1 Inspect the actual registered Coenx tools and their schemas, not only prompt declarations. Both active registration surfaces were inspected.
- [x] COX-0.4.2 Compare registered tools with docs/coenx-video.md, package README/AGENTS, project skills, prompts, and current runtime capability declarations.
- [x] COX-0.4.3 Produce a canonical capability/API inventory with the actual supported/partial/unsupported/available/planned states and their limitations.
- [x] COX-0.4.4 Identify stale, duplicate, misleading, or unregistered tool and skill references. Corrected docs and server-agent descriptions.
- [x] COX-0.4.5 Define and enforce generation/reconciliation rules so docs, LSP metadata, skills, tool descriptions, and examples cannot drift. The deterministic generator derives JSON Schemas + SHA-256 signatures, LSP completion/hover/signature metadata, the API reference, and required-parameter usage templates from COENX_TOOLS + Tool.define source. Drift tests compare the manual runtime Tool.init list, DB registry/docs inventory, skill mirrors, generated schemas/LSP/examples and hashes. Verified: generator --check passes; focused reconciliation suite 8/8 tests, 156 assertions; server typecheck passes. The manual runtime registration list is intentionally retained because consuming COENX_TOOLS directly caused a module initialization stall; CI tests enforce equality instead.

**Evidence:** docs/plans/evidence/coenx-phase0-canonical-tool-inventory-2026-12-12.md; updated docs/coenx-video.md and server tool descriptions.

### COX-0.5 — Session workspace, artifact catalog, and filesystem sandbox

**Status:** DONE — COX-0.5.1 through 0.5.12 have implementation/test evidence, including the compiled packaged-server sandbox/artifact round trip. The independent 64-process/run ceiling remains a tracked security/release blocker; it is not part of the completed packaged-parity proof.

- [x] COX-0.5.1 Approve a session-scoped virtual filesystem rather than a host working-directory convention.
- [x] COX-0.5.2 Approve common virtual mounts: /workspace, /inputs, /artifacts, /docs, and ephemeral /tmp.
- [x] COX-0.5.3 Approve an OS-backed isolation requirement, fail-closed shell execution, and no custom home-grown syscall sandbox.
- [x] COX-0.5.4 Audit current session artifact storage, file endpoints, BunFS path creation, and every Coenx tool output path. Audit report confirms workspace-relative output paths, active FileApi wiring, rooted realpath-safe file reads, no BunFS writer found in inspected source, and no session artifact catalog. See docs/plans/evidence/coenx-phase0-artifact-storage-audit-2026-12-12.md.
- [x] COX-0.5.5 Implement the session artifact catalog and dedicated artifact-ID API: stable ID, virtual path, hash, MIME, size, source/tool, session, timestamps, and retention state. SQLite schema/migration, immutable storage, session-scoped list/read/delete endpoints, generated SDK routes, and handler contract tests are complete. Normal path-based FileApi and filesystem tools remain separate and unchanged. Evidence: `packages/db/test/session-artifact-store.test.ts`, `packages/server/test/server/artifact-api.test.ts`, SDK generation, server typecheck.
- [x] COX-0.5.6 Prototype Bubblewrap availability and required namespace behavior on this Linux host; document an explicit unavailable/fail-closed path. The Bubblewrap 0.11.1 prototype was promoted into a dedicated server-agent sandbox tool with fail-closed startup checks and resource limits.
- [x] COX-0.5.7 Implement workspace supervisor and per-session mount lifecycle. coenx_sandbox_exec creates unique per-run mounts below a hashed per-session root, removes runs after completion, cleans the full session root on session deletion, and performs PID/start-identity-based stale-run recovery both on startup and before reuse. Active concurrent runs are preserved.
- [x] COX-0.5.8 Implement path normalization, mount permission checks, symlink escape rejection, quota enforcement, and cleanup/recovery. Virtual paths reject traversal, empty segments, backslashes, NULs, and paths outside approved mounts. Workspace, inputs, and docs are read-only; artifacts and /tmp are bounded tmpfs mounts. Symlinked workspace/docs/storage roots, symlink/special output files, and unsafe output paths are rejected. SQLite artifact quota reservations and cleanup/recovery remain independently enforced.
- [x] COX-0.5.8a Implement atomic per-session quota reservations with expiry/release and concurrent oversubscription protection. Verified by sequential quota-boundary and concurrent reservation regression tests.
- [x] COX-0.5.8b Implement artifact deletion, retention cleanup, and crash recovery. Verified cross-session denial, explicit deletion, retention expiry, pending-delete recovery, and orphan staging cleanup.
- [x] COX-0.5.9 Make attachment inputs read-only and generated outputs writable through the same artifact catalog. A separate artifact-ID upload endpoint imports attachments only under /inputs; the sandbox materializes them with mode 0400 and mounts the directory read-only. Commands write under /artifacts tmpfs; validated output bytes are imported as immutable session artifacts. .coenx4, MP4, and narration WAV outputs are also catalog-backed. Ordinary FileApi upload/read/write behavior is unchanged.
- [x] COX-0.5.10 Execute Coenx POSIX commands inside the dedicated sandbox and prove they cannot read/write the host home, sibling sessions, devices, or network. Server tool registration is live on local Linux. Regression tests verify distinct network namespace/empty route, absent host home and devices, invisible sibling-session data, read-only workspace/inputs/docs, writable bounded artifacts, and private /tmp. Remote SSH and non-Linux sessions fail closed rather than falling back to host execution.
- [x] COX-0.5.11 Inject the sandbox mount map, command availability, permissions, quotas, and artifact conventions into the agent's built-in session bootstrap. The block is included only for local Linux sessions; remote and non-Linux sessions do not receive misleading instructions. /docs/sandbox-reference.md is bundled into the read-only docs mount.
- [x] COX-0.5.12 Run the same checks against Bun development and compiled server binaries. Bun development and packaged Linux binary both pass authenticated `/global/health` with no missing-InstanceRef startup failure. The packaged process was then driven through a real `coenx_sandbox_exec` model tool call using a local OpenAI-compatible test provider: command exit 0; one 29-byte output imported with opaque artifact ID `art_1c1d039c-2f27-4dbd-84e7-ef8839a51997`; artifact read by ID returned HTTP 200 and byte/hash equality; a second session saw an empty list and received HTTP 400 when attempting to read the first session's artifact. Evidence and exact hashes: `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`.

**Evidence:** sandbox threat model, mount contract, automated isolation tests, host-escape attempts, cross-session tests, Bun/compiled E2E logs.

### COX-0.6 — Fast package output and direct app Canvas viewer

**Status:** DONE — package contents and public metadata, artifact-ID delivery, app Canvas viewer, generated media registration, and event bridge have regression coverage.

- [x] COX-0.6.1 Confirm .coenx4 contains renderable composition/source and referenced assets with minimal public loader metadata. Pack/unpack and browser-reader tests verify composition.json, coenx.json, player.html, embedded media, and interactive composition data.
- [x] COX-0.6.2 Keep deep verification, private capability details, traces, prompts, secrets, and answer keys outside public package metadata. Arbitrary caller metadata was removed from the public manifest; the manifest now has a fixed loader field set. Regression assertions reject meta, book/chunk provenance, and source-verification fields in public metadata. Grounding provenance remains in private session artifact metadata.
- [x] COX-0.6.3 Ensure the app viewer mounts the shared runtime directly in its side tab using the session artifact ID rather than a path-based FileApi read or standalone HTML player. App browser-mode smoke verifies artifact-ID fetch, container decode, and direct `mountInteractivePlayer` mounting.
- [x] COX-0.6.4 Use the session artifact/file endpoint for all generated Coenx outputs; eliminate BunFS paths from tool results and agent context. .coenx4, MP4, and generated narration WAV are registered in the session artifact catalog with opaque IDs and MIME/hash/size metadata. Generated MP4 and interactive-container previews use the artifact API; manually selected workspace videos retain the ordinary FileApi. Artifact upload is a distinct endpoint; normal file operations are not merged.
- [x] COX-0.6.5 Preserve immediate DRAFT/VERIFYING preview while verification proceeds independently. App shows DRAFT; server verifier keeps incomplete artifacts at VERIFYING.
- [x] COX-0.6.6 Verify exact packed artifact hash and agent event bridge end-to-end. Server test packs a real `.coenx4`, registers it, verifies byte-for-byte equality and SHA-256, and tests same-virtual-path replacement. App tests verify completed pack events open `video:artifact:<id>` and refuse path fallback when the artifact ID is missing.

**Evidence:** packages/coenx-video/test/container.test.ts, container-browser.test.ts, packages/server/test/server/artifact-api.test.ts, packages/server/test/tool/coenx-artifact.test.ts, packages/app/src/pages/session/video-preview-panel.test.tsx, video-side-tabs.test.tsx, and coenx-interactive-panel.test.tsx. Live HTTP/server packaging remains constrained by the documented startup/build environment issue.

---

## Phase 1 — Approved product contract and versioned design spec

**Phase status:** DONE  
**Approval state:** S01–S20 approved; engineering specification and traceability deliverables complete. Runtime implementation remains in its later phases.

- [x] COX-1.1 Record output contract, Canvas backends, input/accessibility, scene graph, physics scope, determinism, packaging, privacy, and release decisions.
- [x] COX-1.2 Record restricted .coenx.ts, typed AST execution, and no arbitrary JavaScript.
- [x] COX-1.3 Record the first-release implementation choice: restricted AST + trusted Rust sidecar + OS-backed shell sandbox; no custom WASM runtime.
- [x] COX-1.4 Produce versioned language grammar and AST contract. Evidence: docs/plans/coenx-language-grammar-ast-v1.md (COX-LANG-001 v1.0.0); current prototype gap explicitly documented.
- [x] COX-1.5 Produce schema/ABI evolution and v1 migration spec. Evidence: docs/plans/coenx-schema-abi-evolution-v1.md (COX-SCHEMA-001 v1.0.0); migration code and conformance fixtures remain follow-on implementation.
- [x] COX-1.6 Produce renderer/input/physics capability contract and unit conventions. Evidence: docs/plans/coenx-renderer-input-physics-contract-v1.md (COX-RENDER-001 v1.0.0); backend parity and unit-adapter implementation remain later work.
- [x] COX-1.7 Produce sandbox threat model, process contract, quotas, and platform support matrix. Evidence: docs/plans/coenx-sandbox-threat-model-platform-contract-v1.md (COX-SANDBOX-001 v1.0.0). Process-count ceiling enforcement is explicitly an implementation blocker and remains open under the sandbox execution work.
- [x] COX-1.8 Produce internal docs/agent-development-system architecture and private-data boundary spec. Evidence: docs/plans/coenx-agent-development-private-boundary-v1.md (COX-AGENT-001 v1.0.0); generated API manifests and public/private validation still require runtime enforcement.

## Phase 2 — Physics selection spike

**Phase status:** DONE

- [x] COX-2.1 Build reproducible fixtures for body counts, collision-heavy scenes, joints, snapshots, and deterministic replay. Eight engine-independent fixtures v1 are generated with seeded inputs, fixed 1/60 s stepping, stable insertion order, distance/revolute joints and named snapshot checkpoints. Validation: 7 tests / 38 assertions, deterministic replay hashes, package typecheck and formatting pass. Evidence: `docs/plans/evidence/coenx-phase2-physics-fixtures-2026-12-13.md`.
- [x] COX-2.2 Benchmark the current solver, Rapier 2D deterministic WASM, Box2D 3.1, current Box2D 3.3, and Rapier 3D WASM. Five isolated, order-rotated process rounds with one warmup and three measured runs per process produced 15 measured full-fixture runs per candidate/fixture. The current-release Box2D 3.3 adapter won all eight supported 2D fixture categories against the other external 2D candidate. Accepted result: `packages/coenx-video/benchmarks/physics/results/physics-matrix-rotated-2026-12-14T06-07-40.774Z.json`. Full source pins, raw distributions and trade-offs: `docs/plans/evidence/coenx-phase2-physics-benchmark-2026-12-14.md`.
- [x] COX-2.3 Measure cold start, bundle size, memory, p50/p95/p99 step latency, and snapshot/replay overhead. The accepted matrix records module/WASM initialization, package/runtime asset bytes, RSS/heap observations, per-step percentiles, named checkpoint capture and native restore timings. Rapier 2D/3D and Box2D 3.3 native snapshot restore hashes passed every supported fixture in all five process rounds; Box2D 3.1 wrapper 4.2.0 exposes JSON state checkpoints only. Box2D 3.3 snapshot images are experimental and version-bound. Evidence: `docs/plans/evidence/coenx-phase2-physics-benchmark-2026-12-14.md`.
- [x] COX-2.4 Compare browser, Bun, packaged browser, and MP4 bake parity. A deterministic falling/colliding 2D scene was compared across LivePhysicsWorld, Bun fallback, the standard bake simulation/Rust sidecar, compiled Canvas browser, unpacked `.coenx4` standalone player and an FFmpeg-decoded MP4 frame. Direct numeric poses/velocities match to 9 decimal places; browser/MP4 color centroids are within 1.25 stage px. The probe found and fixed a 0.01 vs 0.001 px collision-separation slop mismatch. Evidence: `docs/plans/evidence/coenx-phase2-renderer-parity-2026-12-14.md`.
- [x] COX-2.5 Verify dependency health, licensing, deterministic guarantees, and upgrade policy. Exact pins/source commits and license files were inspected; all candidate packages declare zero runtime dependencies; a separate npm audit returned zero advisories. Box2D 3.3 core documents cross-platform determinism, while its snapshot image format remains experimental. Exact upgrade/replay constraints: `docs/plans/evidence/coenx-phase2-dependency-review-2026-12-14.md`.
- [x] COX-2.6 Select one canonical 2D engine adapter or record measured rejection reasons; do not ship two production engines without evidence. Selected Box2D 3.3.0 through `box2d3-wasm@7.0.1` as the canonical 2D engine for Phase 5 adapter integration: it won all eight external 2D fixture categories, has a 0.83 MB measured runtime JS/WASM payload, and passed native snapshot restore hashes. Rapier 2D remains the tested fallback, not a second production dependency. Experimental snapshots are ephemeral/version-bound only. Decision and caveats: `docs/plans/evidence/coenx-phase2-engine-selection-2026-12-14.md`.

## Phase 3 — Core schema and scene graph v2

**Phase status:** DONE — COX-3.1 through COX-3.5 accepted on 2026-12-16.

- [x] COX-3.1 Design versioned schema migration from composition v1. Contract freezes the v1 field inventory and defines versioned wire types, a pure sequential migration chain, canonical validation order, explicit container/CML version boundaries, all JSON ingress points, forward-read/current-write rollout and the COX-3.5 acceptance matrix. V2 tree/group/constraint field mappings remain deliberately gated by COX-3.2/3.3. Design: `docs/plans/coenx-composition-v2-schema-and-migration-contract.md`.
- [x] COX-3.2 Add hierarchical groups and reusable prefabs/components. Added v2 group/prefab types, bounded structural validation, per-scope path/clip/mask/paint validation, typed parameter bindings and deterministic detached prefab expansion. Focused coverage: 8 tests / 40 assertions; full package: 191 tests / 696 assertions; typecheck/lint pass. Evidence: docs/plans/coenx-hierarchical-groups-and-prefabs-v2.md and docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md. Renderer/MP4/physics integration remains in Phases 4/5.
- [x] COX-3.3 Add constraints, physics bodies/colliders/joints, and verification metadata. Implemented typed constraints and scene-local addresses, 2D/3D physics declarations with SI scales, deterministic dependency ordering/cycle rejection, private verification records and public-payload privacy validation. Legacy runtime defaults and coordinate conversions are explicit; no joints or passing verification state are fabricated. This is a schema/validation deliverable, not a native v2 solver or renderer. Evidence: docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md.
- [x] COX-3.4 Align CML and typed builder output to the same schema. createComposition() and compileCmlProject() now emit the latest v2 model by default; explicit V1 builder/compiler compatibility APIs remain. Evidence: latest-authoring-api.test.ts and the Phase 3 acceptance report.
- [x] COX-3.5 Test legacy v1 fixtures and explicit migration behavior. Added deterministic, non-mutating V1-to-V2 migration, frozen fixtures, field/default/reference tests, version errors, semantic V1-to-V2-to-guarded-V1 equivalence, normalization at CLI/browser/container/DB/server/interactive boundaries and latest-write coverage. Final Coenx suite: 232 tests / 806 assertions; Coenx and server typechecks pass. Evidence: docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md.

## Phase 4 — Canvas-first runtime

**Phase status:** TODO

- [ ] COX-4.1 Make WebGL2 the default renderer on capable devices.
- [ ] COX-4.2 Make Canvas2D a complete tested fallback.
- [ ] COX-4.3 Paint all scene visuals and control appearances into the single visible Canvas.
- [ ] COX-4.4 Implement centralized event-driven pointer, touch, stylus, keyboard, and focus routing.
- [ ] COX-4.5 Implement semantic/focus bridges and native text input bridge only where needed.
- [ ] COX-4.6 Implement hit-testing, transformed coordinate mapping, input coalescing, and latency instrumentation.
- [ ] COX-4.7 Implement shader cache/lazy compilation, context-loss recovery, render resource governor, and backend parity tests.

## Phase 5 — Physics integration and replay

**Phase status:** TODO

- [ ] COX-5.1 Build one canonical physics adapter.
- [ ] COX-5.2 Implement fixed-step 60 Hz accumulator and deterministic event ordering.
- [ ] COX-5.3 Implement deterministic input log, snapshots, rewind/seek, and replay hashes.
- [ ] COX-5.4 Map physics transforms and events into the shared scene graph.
- [ ] COX-5.5 Define overload behavior that preserves simulation correctness and degrades rendering independently.
- [ ] COX-5.6 Prove browser/MP4 parity under the supported deterministic contract.

## Phase 6 — Agent specification, restricted language, and built-in documentation

**Phase status:** TODO  
**Important:** This phase's documentation and language authoring are internal DiveeOI capabilities, not public package files.

- [ ] COX-6.1 Build the internal storyboard/project-contract/test-intent stage for educational/explainer requests.
- [ ] COX-6.2 Implement restricted .coenx.ts parser, type checker, AST lowering, bounds, diagnostics, and deterministic execution.
- [ ] COX-6.3 Implement active Coenx LSP: completion, hover, diagnostics, references, symbols, and code actions.
- [ ] COX-6.4 Build the versioned built-in docs engine and internal docs browser, with search, navigation, examples, related docs, and pin/attach.
- [ ] COX-6.5 Author Coenx Video docs: schema, syntax, built-in APIs, scene graph, Canvas, input, physics, timeline, determinism, packaging, verification, and troubleshooting.
- [ ] COX-6.6 Author Motion docs: story/pacing, motion principles, easing, transitions, camera, composition, typography, layout, and visual recipes.
- [ ] COX-6.7 Author DiveeOI docs: app/session setup, model/provider configuration, Voice/TTS, Targeted Learning, provenance, tools/plugins, artifacts, sandbox, and orchestration.
- [ ] COX-6.8 Build internal agent bootstrap and role profiles that automatically tell the agent about the docs collections and session sandbox.
- [ ] COX-6.9 Build and test skill packs for Coenx authoring, motion design, educational explainers, physics/interactions, assets/media, and verification/repair.
- [ ] COX-6.10 Define versioned plugin/tool contracts, slash commands, lifecycle hooks, setup recipes, and capability-aware examples.
- [ ] COX-6.11 Generate/reconcile docs and LSP/API references from canonical schemas; reject undocumented or invented APIs.
- [ ] COX-6.12 Ensure all docs, prompts, tools, skills, plugins, commands, hooks, and traces remain internal and are absent from public package metadata.

## Phase 7 — Verification, app delivery, and publication

**Phase status:** TODO

- [ ] COX-7.1 Build full Chromium E2E around the exact packed .coenx4 artifact.
- [ ] COX-7.2 Add cross-browser smoke tests from the beginning.
- [ ] COX-7.3 Add real app/session artifact delivery and explicit schema-validated agent event bridge E2E.
- [ ] COX-7.4 Add screenshot, visual, audio, media, accessibility, and input checks.
- [ ] COX-7.5 Bind private verification evidence to source/package hash and engine versions.
- [ ] COX-7.6 Implement fail-closed lifecycle: DRAFT → VERIFYING → TECHNICALLY_VERIFIED → VERIFIED/PUBLISHED after required technical and editorial gates.
- [ ] COX-7.7 Test all failure paths and atomic publication/rollback.

## Phase 8 — Deferred extension and 3D scope

**Phase status:** DEFERRED until earlier gates pass

- [~] COX-8.1 Stabilize reusable prefabs and declarative custom behavior. Deferred until the core schema/runtime is stable.
- [~] COX-8.2 Re-evaluate isolated WASM extensions only with a concrete requirement and measured benefit; no first-release WASM custom modules.
- [~] COX-8.3 Integrate advanced 3D rigid-body physics after 2D parity and resource gates.
- [~] COX-8.4 Evaluate soft bodies/cloth/fluids as separately scoped features, not implicit requirements.

## Phase 9 — Performance, internal docs rollout, and release

**Phase status:** TODO

- [ ] COX-9.1 Benchmark minimum, recommended, and high-performance reference devices.
- [ ] COX-9.2 Tune CPU/GPU/memory and input/render latency against measured bottlenecks.
- [ ] COX-9.3 Complete the in-app docs browser and built-in documentation context workflow.
- [ ] COX-9.4 Complete internal agent setup packs, skills, plugins, commands, and hooks; verify registry consistency.
- [ ] COX-9.5 Run engineering-owned scripted and manual exploratory testing before user acceptance.
- [ ] COX-9.6 Complete feature-flag rollout, rollback, compatibility, and release checklist.

---

## Execution log

### 2026-12-12 — Plan approval and repository intake

- **DONE:** Located the exact maintained plan in ~/Downloads/coenx-canvas-first-interactive-simulation-plan-2026-12-10 (1).md.
- **DONE:** Copied it to docs/plans/coenx-canvas-first-interactive-simulation-plan.md without overwriting the existing renderer roadmap.
- **DONE:** Verified byte-for-byte identity with SHA-256 573e5c404ecc5398f53918d6ae107c46ab8f3ebbba02b559022d347afcff79fc before the approval updates.
- **DONE:** Recorded S09, S19, and S20 approvals and consolidated implementation authorization in the maintained plan.
- **DONE:** Added the approved filesystem-sandbox and integrated internal documentation/agent-development architecture.
- **IN_PROGRESS:** COX-0.1 worktree inventory and Phase 0 baseline. Next action: capture the current branch/diff and protected files before implementation edits.

## Change/evidence ledger

| Date | Task | Change | Evidence |
|---|---|---|---|
| 2026-12-12 | Plan intake | Added approved plan to docs/plans/ | Source/destination SHA-256 matched before plan update |
| 2026-12-12 | S09/S19/S20 | Recorded user approval and implementation authorization | Updated plan review ledger |
| 2026-12-12 | Sandbox/docs architecture | Added virtual FS and private IDE-style docs/agent setup contracts | Approved plan section 23.1 |

### Live execution note — 2026-12-12 05:30 EET

- COX-0.1.1 completed: docs/plans/coenx-canvas-phase0-baseline-2026-12-12.md captures branch task/voice-browser-e2e, HEAD 039b03c30b4a8620538b1a367e944c19d7f8df2a, all 188 pre-existing status rows, relevant diff summaries, package scripts, and the protected-path boundary.
- COX-0.1.3 completed: docs/plans/INDEX.md registers the canvas-first plan and TODO as separate LIVE documents. The existing coenx-video-renderer-roadmap.md remains LIVE and was not replaced. The plans have complementary scope: renderer pipeline/telemetry roadmap versus canvas-first product/agent/runtime/sandbox architecture. No replacement or direct contradiction was identified in the reviewed index and roadmap material.
- COX-0.1.5 completed: the baseline report defines the first change boundary. All pre-existing modified/untracked paths remain protected; no clean/reset/stash/checkout was performed.
- COX-0.1.2 remains open: all 188 pre-existing paths are protected, but ownership cannot safely be attributed from Git status alone.
- COX-0.1.4 remains open: root/Coenx/server scripts were inventoried; no fresh native build or complete package baseline has run.
- COX-0.3.1 completed: the false-positive is in CoenxVideoVerifyTool. validateCoenx() can return {ok:false, issues}, but the old wrapper returned {ok:true, validated} for any non-null result.
- Added packages/server/src/tool/coenx-video-verification.ts and packages/server/test/tool/coenx-video-verify.test.ts. The gate accepts only explicit ok:true; missing, malformed, or ok:false results fail closed. packages/server/src/tool/coenx-video.ts now uses this gate.
- Regression evidence: 3 tests passed, 0 failed, 8 assertions. The test includes a real invalid .coenx4 ZIP passed to validateCoenx(), not a mocked object. An identical copy of the repository test body with only import paths changed to absolute paths was run from /tmp to bypass packages/server/bunfig.toml. The package test preload stalls before even a one-line smoke test executes. The preload configuration was not changed.
- Targeted Oxlint on the new helper and test: 0 warnings, 0 errors. The broader three-file lint invocation returned 0 errors and 10 warnings in the existing large coenx-video.ts module; none were reported in the new helper/test files.
- Standalone TypeScript 5.8.2 check of coenx-video-verification.ts passed. The package's configured tsgo executable is absent from node_modules/.bin, so the full package typecheck remains unverified.
- COX-0.3.2 and COX-0.3.3 remain open. The fix currently gates the structured ok:false result, but source/artifact SHA-256 binding has not been implemented and full verification is not complete. COX-0.3.4 still needs negative fixtures for missing runtime features, corrupted assets, and hash mismatches. COX-0.3.5 still needs proof that DRAFT/preview cannot become VERIFIED without every required gate.
- Additional containment risk to test: resolveRealOutputRoot() canonicalizes instance/worktree roots but constructs the renders child path lexically. Check whether a symlinked renders directory or output target can redirect pack/audio writes outside the worktree. This is an unverified risk, not a reproduced exploit.
- No native Rust build/tests, full Coenx package suite, full server typecheck, browser E2E, or app file-endpoint test was run in this step.



### Verification update — 2026-12-12 05:34 EET

- Refined the production seam: validateCoenxContainerForVerification() now performs the lazy import, invokes the real validateCoenx(), and normalizes its actual structured result. CoenxVideoVerifyTool uses this exact function. Lazy import is preserved so the container packer is not loaded merely by importing the server tool.
- The repository test file itself now passes using a minimal external Bun config with an absolute test root/path, bypassing only the server package's OpenTUI/test preload. Command: bun --config=/tmp/coenx-bunfig.toml test /home/ababado/DiveeOI-ai-learning-update/packages/server/test/tool/coenx-video-verify.test.ts --timeout=5000 --reporter=dots. Result: 3 passed, 0 failed, 6 assertions.
- Targeted Oxlint: 0 warnings, 0 errors. Standalone TypeScript 5.8.2 strict check of the helper: passed.
- A full CoenxVideoVerifyTool test requiring Agent.defaultLayer was attempted and exceeded the 30-second limit before completing. It was removed; no test result is claimed for full Agent/tool initialization. The helper under test is the exact real container-validation boundary used by the production tool.
- The standard server preload still stalls even on a one-line smoke test. No package configuration was changed.

### Baseline and containment update — 2026-12-12 05:42 EET

- COX-0.2.1 DONE: the complete packages/coenx-video/test suite ran with one worker and max-concurrency 1. Result: 169 passed, 0 failed, 571 assertions, 23 files, 30.20 seconds.
- COX-0.2.5 DONE: current exact-worktree test counts are recorded separately from historical prior-audit claims in the baseline report. Historical native/typecheck results are not presented as current.
- COX-0.2.2 remains open: package tsgo script cannot run because the native-preview CLI's Linux tsgo executable is absent. Strict TypeScript 5.8.2 checks passed only for the new server helper files.
- COX-0.2.3 remains open: cargo fmt --check passed; native Rust unit tests were not run. Coenx package Oxlint had 0 errors and one existing unused-variable warning in scripts/bench-live-physics.ts.
- COX-0.2.4 remains open: package-level container/browser test files ran as part of the full suite, but the direct DiveeOI app-side viewer smoke test was not run.
- Added packages/server/src/tool/coenx-video-paths.ts and packages/server/test/tool/coenx-video-paths.test.ts. Pack and audio output writers now use canonical output-directory resolution. Symlinks escaping the active project, including links to sibling projects inside the same worktree, are rejected; internal symlinks resolve to their canonical in-project directory. Permission preflight does not create the output directory, and actual writes re-resolve/prepare it.
- Error responses from the path resolver are generic and do not include absolute host paths. The container verifier helper also sanitizes the artifact path and returns a generic error on thrown validation failures.
- Path boundary tests reproduced the external renders-symlink escape before the fix; the final suite covers external/sibling escape rejection, in-project canonicalization, no-create preflight, and normal output.
- Final server regression suite: 9 passed, 0 failed, 16 assertions across two files. New helper/test files: Oxlint 0 warnings/errors, strict TypeScript 5.8.2 check passed, Prettier check passed.
- COX-0.3.2/.3.3/.3.4/.3.5 remain open overall. The actual container-validation boundary is tested, but a full CoenxVideoVerifyTool/Agent.defaultLayer integration test did not complete within the 30-second bound; no wrapper integration pass is claimed. Hash binding, missing-runtime/corrupt-asset/hash-mismatch fixtures, and DRAFT-to-VERIFIED gating remain open.



### Inventory/preservation reconciliation — 2026-12-12 12:06 EET

- COX-0.1 DONE. Frozen snapshot contains 198 pre-existing dirty paths: 140 modified, 2 deleted, 56 untracked. Each path is in the protected-path JSON with SHA-256 for regular files.
- The two new evidence files add two task-owned untracked files; current worktree total is 200 dirty paths. They are not misrepresented as pre-existing work.
- All 198 pre-existing paths are protected. Individual human ownership is unconfirmed unless documented; Git cannot prove authorship. No pre-existing path was staged, reset, cleaned, stashed, reverted, overwritten or deleted.
- Earlier observations of 188 and 198 dirty paths differ by ten. The 188-path list was not retained, so that delta cannot be reconstructed. The new 198-path snapshot is the first durable path-level baseline.
- Branch/HEAD and package scripts are recorded in the reconciliation report. Existing renderer roadmap was compared and retained; no direct conflict was found. It remains active for renderer WP6/WP7 and feature parity, while the canvas-first plan governs the newly approved interactive/sandbox/app integration lane.
- COX-0.2.3 DONE: offline native Cargo test build succeeded; 16 Rust tests passed; cargo fmt --all -- --check passed.
- Current Coenx suite remains 169 passed / 571 assertions / 23 files. Coenx Oxlint: 0 errors, one existing unused MOLECULES warning.
- Official tsgo remains unavailable. Fallback TypeScript 5.8.2 package check reports one diagnostic at packages/coenx-video/src/render/native.ts:118:51 (assetPath not assignable to ImageNode); that source file is clean in Git. This is recorded as a baseline issue, not modified in the inventory task.
- COX-0.2.4 and the overall Phase 0 exit gate remain open: direct packed browser proof/app-side viewer smoke and sandboxed artifact delivery have not been demonstrated in this pass.


### 2026-12-12 12:42 EET — verifier and browser continuation

- COX-0.2.2 and COX-0.2.4 are now DONE with current typecheck, browser-reader, Canvas/SVG runtime, and app viewer smoke evidence.
- COX-0.3.2 through COX-0.3.5 are now DONE. The verifier is hash-bound to immutable artifact/source bytes and fails closed; invalid/missing/corrupt fixtures pass; previews stay DRAFT/VERIFYING until all eight required gates are explicit true.
- Current verifier deliberately leaves engine versions, capabilities, test evidence, runtime playback, and artifact-specific app preview pending. This is not a claim that all verification features exist.
- Phase 0 remains IN_PROGRESS. COX-0.4 canonical registry/docs/skills reconciliation, COX-0.5 session workspace/artifact sandbox, and COX-0.6 live file endpoint/compiled-server app integration remain open.
- Evidence: docs/plans/evidence/coenx-phase0-verifier-browser-proof-2026-12-12.md.


### 2026-12-12 12:50 EET — canonical registry audit

- COX-0.4.1 through COX-0.4.4 are DONE. The DB session-runner and server-agent tool registries are both active and expose separate tool sets/schemas; their shared names are not interchangeable.
- Updated docs/coenx-video.md with both registries, the 20-skill inventory, the code-backed capability truth and the actual backend limitations. Corrected .agents/skills/README.md from 19 to 20.
- Corrected server-agent tool descriptions that pointed to DB-only preview/reference tools; server guidance now uses its registered check_frame/export/pack/lesson path.
- COX-0.4.5 remains open until automated drift checks enforce the documented reconciliation rules. The exported server COENX_TOOLS array is not consumed by the active manual registry; this remains a known duplicate-list risk.
- Evidence: docs/plans/evidence/coenx-phase0-canonical-tool-inventory-2026-12-12.md.


### 2026-12-12 12:55 EET — automated inventory drift guard

- Added `packages/server/test/tool/coenx-video-inventory.test.ts`: verifies server definitions against manual registry and COENX_TOOLS, DB tool names against docs, 20 project skills against the bundled index, and server descriptions against their registered tool surface.
- Server typecheck passed; combined verifier/path/inventory regression suite: 20 passed, 0 failed, 49 assertions.
- COX-0.4.5 remains open only for schema-signature generation and future LSP metadata synchronization; tool-name, docs and skill drift now have automated coverage.
- Evidence: docs/plans/evidence/coenx-phase0-canonical-tool-inventory-2026-12-12.md.


### 2026-12-12 13:12 EET — artifact storage and file path audit

- COX-0.5.4 DONE: audited server/DB Coenx output paths, active FileApi routes/handlers, file-read containment, BunFS references, and app path-based preview bridge. Evidence: docs/plans/evidence/coenx-phase0-artifact-storage-audit-2026-12-12.md.
- Scoped Coenx QA/verification inputs (`check_frame`, `check_video`, `check_audio`, `verify`) to the active project root; rejects traversal, outside absolute paths, symlink escapes, missing files, and BunFS paths. Commit: `1882618 fix(coenx): scope media inputs to project root`.
- Server typecheck passed; combined server inventory/verifier/path tests: 24 passed, 0 failed, 56 assertions.
- Historical note: at this point in the audit, quotas/cleanup and the artifact catalog were not yet implemented. See the 2026-12-12 14:xx artifact lifecycle/API/viewer entries below for completed work and remaining mount-permission gaps.
- COX-0.6.3 and COX-0.6.5 DONE: direct shared runtime side-tab mounting and DRAFT/VERIFYING separation are covered. Live FileApi E2E and compiled-server tests remain open.


### 2026-12-12 13:30 EET — Bubblewrap prototype and artifact catalog contract

- COX-0.5.5 DONE: defined the session artifact catalog schema, virtual API contract, immutable finalize protocol, quotas, retention/recovery, compatibility rollout and acceptance tests. Evidence: `docs/plans/evidence/coenx-session-artifact-catalog-contract-2026-12-12.md`.
- COX-0.5.6 DONE: Bubblewrap 0.11.1 prototype succeeded on this Ubuntu host with isolated namespaces, read-only workspace, writable artifacts, private `/tmp`, hidden home/devices, and isolated network namespace. Automated test: 1 passed, 0 failed. Evidence: `docs/plans/evidence/coenx-phase0-bubblewrap-prototype-2026-12-12.md`.
- COX-0.5.10 remains open: prototype is not yet wired into the app command runner; fail-closed runtime enforcement and sibling-session tests remain required.
- Test commit: `936b2ad test(coenx): prototype bubblewrap isolation`.


### 2026-12-12 13:45 EET — initial artifact catalog schema implementation

- Added `session_artifact` Drizzle table and additive migration with session cascade, source-artifact self-reference, immutable storage-key uniqueness, SHA-256/size/path checks, active virtual-path uniqueness, retention/listing and same-session hash indexes.
- Added fresh-database schema regression covering all 16 columns, indexes/partial uniqueness and both foreign keys.
- DB migration generator `--check` passes; DB typecheck passes; DB migration suite 16/16; new artifact schema test 1/1 (7 assertions); Oxlint 0 warnings/errors; Prettier clean.
- Commit: `5fc19d5 feat(db): add session artifact catalog schema`.
- This is schema-only: storage service, atomic file finalization, quota reservations, catalog API, viewer migration and cleanup worker remain open.


### 2026-12-12 13:55 EET — artifact storage service

- Added `SessionArtifactStore.create/list/read`: opaque artifact IDs, hashed session storage directories, validated `/inputs` and `/artifacts` virtual paths, exclusive staging files, fsync + atomic rename, metadata insert compensation, and SHA-256/size integrity checks that quarantine modified bytes as `corrupt`.
- Added storage tests for creation/list/read, session isolation, tamper detection/quarantine, and path traversal. Tests: 3 passed, 0 failed, 22 assertions across catalog schema and storage tests.
- DB typecheck, migration `--check`, Oxlint (0 warnings/errors), and Prettier pass.
- Commit: `56ae802 feat(db): add session artifact storage service`.
- Remaining: catalog API/FileApi integration, quota reservation, attachment import, cleanup/recovery, virtual mount supervisor and app viewer ID migration.


### 2026-12-12 — atomic quota, artifact API, viewer IDs, and packed-output bridge

- COX-0.5.8a DONE: added `session_artifact_reservation` migration/table and atomic `INSERT ... SELECT` quota gate. Active, pending-delete, and corrupt artifact bytes plus unexpired reservations count against the 1 GiB session quota; expired reservations are pruned and `create()` releases its lease in a finalizer. Concurrency test proves two simultaneous 600-byte reservations cannot exceed a 1,000-byte quota.
- COX-0.5.8b DONE: session-scoped artifact deletion uses `active -> pending_delete -> deleted`; retention cleanup and recovery finalize interrupted deletions and remove only recognized orphan staging/final files. Regression suite covers wrong-session deletion, expiry, pending-delete recovery, and staging cleanup.
- COX-0.5.5 DONE: added a separate `/session/:sessionID/artifact` API group for list/read/delete by opaque ID, with server-side hash verification and base64 content response. Generated SDK methods use explicit `sessionID` + `artifactID`. Ordinary `FileApi` and filesystem operations were not changed. Handler contract test verifies response fields, no host path disclosure, cross-session read denial, deletion, and empty post-delete listing.
- COX-0.6.3 DONE: `coenx_video_pack`/`coenx_video_lesson` now register packed bytes in the artifact catalog and return `artifactID`. App Coenx viewer reads through `client.artifact.read({ sessionID, artifactID })`; it does not call `client.file.read` for `.coenx4`. Missing artifact IDs produce an explicit failure, never a path fallback.
- COX-0.6.6 DONE: added a real pack -> catalog registration -> SHA-256/byte-equality/replacement test, plus browser-mode viewer and agent-event bridge tests. Completed pack metadata opens `video:artifact:<id>`; missing artifact IDs are rejected rather than opening a workspace path.
- Verification: DB artifact/schema tests 6/6 passed (37 assertions); server artifact API handler + packed artifact registration tests 2/2 passed (18 assertions); app viewer + event bridge tests 3/3 passed (15 assertions); DB/server/app TypeScript checks passed; DB migration `--check` passed; generated SDK contains `/session/{sessionID}/artifact` and `/session/{sessionID}/artifact/{artifactID}` methods.
- Manual verification boundary: the server's full live startup smoke is still blocked by an existing `InstanceState.context requires an InstanceRef` startup defect, so no live HTTP server claim is made. Handler contract, generated route shape, storage behavior, viewer behavior, and agent-event behavior were tested independently. Bun dev/compiled parity and sandbox supervisor/Bash/PTY integration remain open.
- Normal FileApi and regular read/edit/filesystem operations remain path-based and separate from the artifact-ID API.

### 2026-12-13 22:28 EET — handoff and Phase 0 reconciliation

- COX-0.4.5 is DONE. Four generated outputs now cover schemas/signatures, LSP completion/hover/signature data, human API reference, and required-parameter usage templates. Focused reconciliation tests: 8 passed, 156 assertions; server typecheck and generator --check pass.
- COX-0.5.12 remains OPEN. Packaged Linux build and authenticated health startup pass; Bun sandbox/artifact regression suite passes 9 tests/65 assertions. The actual sandbox + artifact-ID list/read round trip still needs to run through the compiled server process.
- COX-0.4 parent status is DONE. COX-0.5 remains IN_PROGRESS.
- COX-1.5 through COX-1.8 are checked as specifications only; implementation remains in later phases. Phase 8 tasks COX-8.1–COX-8.4 are marked deferred.
- Current tracker totals: 59 checked, 38 open, 4 deferred (101 total), matching the actual checkbox count after COX-3.3–3.5 closure.
- Current entry points: context.md and docs/handoffs/coenx-canvas-first-agent-handoff-2026-12-13.md. Current Phase 0 evidence: docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md.
- Previous 2026-12-12 notes above are historical snapshots; this dated reconciliation is the live Phase 0 status.
