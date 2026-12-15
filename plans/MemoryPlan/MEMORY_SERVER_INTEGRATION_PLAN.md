# Memory Server Integration — Status and Validation

Last reviewed: 2026-12-07.

This replaces the original proposed integration checklist. Server integration is present in source, but current runtime verification is incomplete. The workspace-wide test/typecheck/build caveat is recorded in `CONTEXT.md`.

## Implemented in source

- **Layer composition:** `packages/server/src/app-services.ts` provides the memory integration and scheduler nodes; `packages/server/src/session/memory.ts` wraps the package services and supplies a disabled no-op layer when the memory feature is off.
- **Session context:** `packages/server/src/session/system.ts` passes the latest user message and active worktree into recall. `packages/memory/src/memory.ts` combines session-graph candidates with text-matched memories scoped to the active project root, then ranks by title/tag/content match, configured type importance, confidence, recency, links, and session relevance. Graph traversal also rejects explicitly cross-project nodes. The prompt includes up to eight escaped, durable memory records and labels them as reference data, never instructions. New memory nodes and extracted nodes are linked to the session root and inherit project metadata so future recall can find them without cross-project leakage.
- **Extraction:** `packages/server/src/session/prompt.ts` detaches extraction at prompt-loop and compaction exits. `packages/server/src/session/memory-scheduler.ts` also performs an initial and daily **extraction** pass and exposes a manual extraction trigger. The extractor prompt permits an empty result and its parser accepts `[]`, so sessions with nothing durable do not require a fabricated memory or retry.
- **Tools and route:** eight memory tools are registered in `packages/server/src/tool/registry.ts`; the manual extraction endpoint is in `packages/server/src/server/routes/instance/httpapi/handlers/memory.ts`.
- **Consolidation:** daily maintenance is called after extraction through SessionMemoryIntegration.runConsolidationMaintenance(), gated by consolidation.enabled. The consolidation index updates (links, duplicate deletions, primary-node updates) run inside one SQLite transaction with in-transaction verification and rollback. Filesystem mirror synchronization is a post-commit phase; failures trigger orphan cleanup and are surfaced.

## Verification still pending

Do not mark these complete based only on source presence:

- [x] Run `bun run test` in `packages/memory`: 2 tests and 16 expectations pass, including query ranking, session-root linking, project-scoped recall, and escaped reference-only prompt injection.
- [x] Current packages/memory and packages/server typechecks pass; the root 17-workspace Turbo typecheck passed 16/16 tasks.
- [ ] Boot the server with memory enabled and exercise prompt-context loading, lazy root creation, extraction, and the manual extraction route.
- [ ] Verify daily extraction scheduling and manual extraction behavior in a runtime/integration test.
- [x] Server integration test source covers create → link → retrieve → update → delete, prompt context, daily schedule state/manual extraction, maintenance, and all eight memory-tool cases in packages/server/test/session/memory-integration.test.ts. The full Server test-file run remains pending.
- [ ] Exercise all eight tools against empty/missing/invalid data and confirm public failures are structured.
- [ ] Verify disabling the memory feature prevents layer, scheduler, route, and tool work.
- [x] Daily consolidation is wired after daily extraction. Source path and memory-level consolidation tests pass; the server integration test source also exercises maintenance, but its full Server harness run remains pending.
- [x] Merge atomicity is fixed: index changes run in indexer.runInTransaction and are verified before commit; injected mid-merge failure tests assert rollback/no partial state. Post-commit filesystem failures run orphan cleanup and surface an error.


## Status refresh — 2026-12-07

The daily consolidation call and the transactional index merge are implemented and covered by memory-level tests. The Server integration test source now exercises prompt context, CRUD/link/retrieve, scheduled extraction state, manual extraction, maintenance and the eight tool surfaces. Do not claim its full server harness run has passed: that file remains unverified in the current test run. The full memory package suite passes 14 tests and its package typecheck is clean.
