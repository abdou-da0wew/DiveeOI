# Coenx Phase 0 — preservation and inventory reconciliation

**Captured:** 2026-12-12 12:06 EET
**Repository:** /home/ababado/DiveeOI-ai-learning-update
**Branch:** task/voice-browser-e2e
**HEAD:** 039b03c30b4a8620538b1a367e944c19d7f8df2a

## Frozen pre-existing worktree state

The first durable path-level snapshot contains 198 pre-existing dirty paths:

| Git status | Count |
|---|---:|
| Modified | 140 |
| Deleted | 2 |
| Untracked | 56 |
| Total protected | 198 |

Evidence:
- coenx-phase0-git-status-2026-12-12.txt: frozen porcelain status output (198 records).
- coenx-phase0-protected-paths-2026-12-12.json: each path, status, domain, file kind and SHA-256 for regular files.

The three evidence files themselves were created after the frozen snapshot. They add three task-owned untracked paths, so the current worktree reports 201 dirty paths (140 modified, 2 deleted, 59 untracked).

## Ownership and provenance policy

Git status, diffs, timestamps and hashes establish what is present; they do not establish human authorship. Therefore all 198 pre-existing paths are PROTECTED / ownership unconfirmed wherever no explicit ownership evidence exists. No path is assumed disposable.

The previous log reported 188 dirty paths, followed later by 198. The original 188-path path list was not retained, so the ten-path delta cannot now be attributed path-by-path. This limitation is explicit rather than guessed.

No pre-existing path was staged, reset, cleaned, stashed, reverted, overwritten or deleted during this reconciliation.

## Repository identity and package entry points

- Branch task/voice-browser-e2e; HEAD 039b03c30b4a8620538b1a367e944c19d7f8df2a.
- Root scripts: build variants, Turbo typecheck, Oxlint, smoke and framework tests.
- Coenx package: tsgo typecheck, Bun tests, Cargo release build, Cargo fmt check and Oxlint.
- Server: tsgo typecheck, Bun tests, isolated/remote tests, HTTP API coverage/auth/effect exercises and build.
- App: tsgo project build, Vite build, unit/virtualizer tests and Playwright E2E.

## Renderer roadmap reconciliation

The existing docs/plans/coenx-video-renderer-roadmap.md is retained as an active, complementary roadmap. It covers shared path/clipping semantics, masks/compositing, paint/gradients, bounded effects, authoring language, AI tools/definitions/skills, renderer telemetry/quality gates and GPU 3D with CPU fallback.

The newer canvas-first plan adds a distinct product/integration lane: Canvas-first interactive stage, controls/accessibility, scene graph and custom components, live physics, deterministic recording/replay, verification/repair, artifact/session delivery, OS-backed shell isolation and internal docs/agent-development capabilities.

No direct contradiction was found in the reviewed scope. Do not replace the renderer roadmap. Keep its WP7 telemetry/fixture and WP6/UI integration pointer visible. Use the canvas-first plan for the newly approved interactive simulation, verification, sandbox and app-delivery work. Where both touch tools, rendering or validation, reconcile interfaces and tests rather than creating incompatible parallel implementations.

## Native and package baseline evidence

| Check | Result | Status |
|---|---|---|
| Coenx package tests | 169 passed, 0 failed, 571 assertions, 23 files; single worker | PASS |
| Rust native unit tests | 16 passed, 0 failed | PASS |
| Rust formatting | cargo fmt --all -- --check | PASS |
| Coenx Oxlint | 0 errors; 1 existing unused MOLECULES warning in scripts/bench-live-physics.ts | PASS WITH WARNING |
| Official package typecheck | tsgo cannot run because installed native-preview package lacks Linux executable | BLOCKED |
| Fallback TypeScript 5.8.2 check | src/render/native.ts:118:51: assetPath is not a property of ImageNode | FAIL |
| Direct packed browser proof + app-side viewer smoke | Not rerun in this reconciliation | OPEN |

The fallback TypeScript diagnostic is in a clean tracked source file (packages/coenx-video/src/render/native.ts is not dirty). It is recorded as a baseline defect, not silently changed as part of inventory/preservation work.

The native crate offline cargo test --no-run succeeded, followed by all 16 tests passing. No release sidecar rebuild or deployment was performed.

## Preservation result

Preservation reconciliation is complete conservatively: all pre-existing dirty paths have a frozen path/status/hash inventory and are protected. Exact human ownership remains unknown where the repository provides no evidence. The original 188-to-198 delta cannot be reconstructed because its path list was not saved.

This closes the inventory/preservation task without claiming the entire Phase 0 exit gate is complete. Browser/app proof, full package typecheck recovery, verifier hash binding and sandboxed artifact delivery remain separate Phase 0 work.
