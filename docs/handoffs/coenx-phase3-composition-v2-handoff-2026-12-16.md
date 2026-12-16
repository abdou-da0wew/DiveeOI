# Coenx Phase 3 composition v2 handoff

**Date:** 2026-12-16 (Africa/Cairo)
**Repo:** /home/ababado/DiveeOI-ai-learning-update
**Branch:** task/coenx-phase3-completion
**Base commit:** 06cb88aa0279c7c248355a125df9d6f95368ee80
**Acceptance evidence:** docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md
**Execution tracker:** docs/plans/coenx-canvas-first-interactive-simulation-TODO.md

## Completed scope

COX-3.3–3.5 are implemented: V2 constraint/physics/verification schema and validation; deterministic constraint dependency ordering; aligned latest-write typed/CML APIs; pure V1→V2 migration and frozen fixture checks; normalization at CLI, browser, container, DB, server and interactive compiler boundaries; latest V2 writes for builder, CML, interactive compiler and .coenx4 pack.

Public defaults:
- createComposition() writes V2; createCompositionV1() is explicit compatibility.
- compileCmlProject() writes V2 across supported CML dialects; compileCmlProjectV1() and strict compileCmlProjectV2() remain available.
- compileInteractiveProject() accepts V1/V2 serialized inputs, normalizes/validates V2, checks current runtime compatibility, and writes V2 composition.json.

Server/DB integration:
- DB Coenx tool normalizes JSON/CML and uses the latest compiler.
- Server Coenx tool validates V2; .coenx4 packs canonical V2; MP4 calls use toLegacyRuntimeComposition() at the existing renderer boundary.

## Runtime boundary

There is no native V2 solver or renderer in this phase. The current Canvas/player and MP4 paths still execute via a strict compatibility projection to the V1 runtime. V2-only features that the player cannot represent are rejected, not silently dropped. The migration does not fabricate V1 joints or passing verification records. Container manifest version 4 is independent from composition schema version 2.

## Verification

- Coenx full serialized suite: 232 pass / 0 fail / 806 assertions / 38 files.
- Coenx tsgo --noEmit: pass.
- Server tsgo --noEmit: pass.
- DB Coenx focused tool tests: 19 pass / 41 assertions.
- Oxlint: 0 errors and one pre-existing unused MOLECULES warning.
- Prettier changed/new TypeScript files and git diff --check: pass.
- DB package-wide typecheck is not counted as passing: transitive Coenx browser files require DOM globals not in the DB tsconfig libs.

See acceptance evidence for the full migration map, acceptance matrix, tests and limitations.

## Resume instructions

1. Read this handoff, the acceptance evidence, the schema/migration contract, and the Phase 3 section of the tracker.
2. Preserve the dirty worktree and never stage .hcm/, artifacts/, or either .audit-box2* benchmark directory.
3. Complete the scoped diff review, then make exact-path scoped commits, push task/coenx-phase3-completion, open a PR targeting dev, and verify PR checks.
4. Do not start the separate later middle task before the COX-3 PR is merged/accepted.
5. Do not claim native V2 runtime support; that is later-phase work.

## Publication status

- Pull request: https://github.com/abdou-da0wew/DiveeOI/pull/14
- State at handoff update: OPEN, not draft; base branch dev; head branch task/coenx-phase3-completion.
- The PR contains the implementation and documentation/acceptance commits authored by Abdou. The final repository-context synchronization is committed on the same branch.
- GitHub reports no status checks for this branch; no CI pass is implied.
- The PR has not been merged. No production deployment, database migration, or service restart was performed.
