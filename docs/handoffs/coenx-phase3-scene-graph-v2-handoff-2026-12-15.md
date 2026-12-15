# Coenx Phase 3 continuation handoff — 2026-12-15

| Field                  | Current value                                                                |
| ---------------------- | ---------------------------------------------------------------------------- |
| Checkpoint             | COX-3.3 schema/validation WIP                                                |
| Repository             | `/home/ababado/DiveeOI-ai-learning-update`                                   |
| Branch                 | `task/voice-browser-e2e`                                                     |
| HEAD                   | `5c3c309deed81ca2906005dc0fd64c1469c3bb2c`                                   |
| Last completed commit  | `5c3c309 feat(coenx): add hierarchical scene graph and prefabs`              |
| Authoritative context  | `context.md`                                                                 |
| Execution tracker      | `docs/plans/coenx-canvas-first-interactive-simulation-TODO.md`               |
| Current WIP checkpoint | `docs/plans/evidence/coenx-phase3-cox33-schema-validation-wip-2026-12-15.md` |

## 1. Read first

1. `context.md` — current repo/task context and non-negotiable preservation rules.
2. This handoff — current state and exact continuation steps.
3. `docs/plans/coenx-canvas-first-interactive-simulation-plan.md` — approved plan.
4. `docs/plans/coenx-canvas-first-interactive-simulation-TODO.md` — stable task IDs and acceptance gates.
5. `docs/plans/coenx-composition-v2-schema-and-migration-contract.md` — versioning/migration contract plus COX-3.3 draft boundary.
6. `docs/plans/coenx-hierarchical-groups-and-prefabs-v2.md` — completed COX-3.2 design.
7. `docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md` — historical COX-3.2 acceptance evidence.
8. `docs/plans/evidence/coenx-phase3-cox33-schema-validation-wip-2026-12-15.md` — current COX-3.3 implementation/verification snapshot.
9. `packages/coenx-video/AGENTS.md` and the workspace quality rules before editing package code.

The approved plan and execution tracker remain authoritative. Model types and structural tests do not prove runtime support.

## 2. Actual objective

Continue the approved Canvas-first interactive simulation / educational-video project phase-by-phase. The goal is an interactive authoring, simulation, rendering, replay, artifact, and verification system rather than only an MP4 exporter. S01–S20 are approved. Preserve the separation between the current canvas-first plan and the older renderer roadmap.

## 3. Phase status

- Phase 0: DONE — 40 checked.
- Phase 1: DONE as specification deliverables — 8 checked.
- Phase 2: DONE — 6 checked. Box2D 3.3.0 via `box2d3-wasm@7.0.1` is selected as the Phase 5 2D adapter candidate. Rapier 2D is the measured fallback. Box2D snapshot images remain experimental/version-bound; durable replay uses deterministic input logs.
- Phase 3: IN PROGRESS — COX-3.1 and COX-3.2 done; COX-3.3 WIP but unchecked; COX-3.4 and COX-3.5 open.
- Phase 4: OPEN — 7 tasks.
- Phase 5: OPEN — 6 tasks.
- Phase 6: OPEN — 12 tasks.
- Phase 7: OPEN — 7 tasks.
- Phase 8: 4 items deliberately DEFERRED.
- Phase 9: OPEN — 6 tasks.

Tracker totals remain **56 checked, 41 open, 4 deferred** (101 subtasks). COX-3.3 is not checked, so the counts do not change.

## 4. Completed work before this checkpoint

### Phase 0

- 40/40 closed, including the packaged-server sandbox/artifact flow.
- Evidence: `docs/plans/evidence/coenx-phase0-packaged-server-parity-2026-12-13.md`.

### Phase 1

- 8/8 specification deliverables complete. These are contracts/specifications, not proof that every runtime exists.

### Phase 2

- Eight engine-independent physics fixtures and a five-process-round, order-rotated benchmark were used to compare candidates.
- Box2D 3.3.0 / `box2d3-wasm@7.0.1` selected as the canonical 2D integration candidate for Phase 5. Rapier 2D remains a fallback.
- COX-2.4 demonstrated parity across Bun live/fallback, native sidecar bake, browser, unpacked `.coenx4`, and decoded MP4 for the tested fixture.
- Numeric state matched to 9 decimals; browser/MP4 visual centroid difference remained within 1.25 px for the tested object.
- Evidence files are indexed in `docs/plans/INDEX.md`, including fixture, benchmark, renderer parity, dependency review, and engine selection.

### Phase 3

- COX-3.1 completed the v1/v2 schema/migration boundary contract.
- COX-3.2 completed recursive groups, reusable prefabs, parameter bindings, resource scoping, bounded structural validation, stable node addresses, and detached deterministic prefab expansion.
- COX-3.2 was committed as `5c3c309`.
- COX-3.2 evidence: 8 focused tests / 40 assertions; 191 tests / 696 assertions across the full Coenx package; typecheck/lint/format checks passed (one pre-existing unused `MOLECULES` warning).

## 5. Current uncommitted COX-3.3 work

New model modules:

- `packages/coenx-video/src/model/constraints-v2.ts`
- `packages/coenx-video/src/model/physics-v2.ts`
- `packages/coenx-video/src/model/physics3d-v2.ts`
- `packages/coenx-video/src/model/scene-graph-v2-addresses.ts`
- `packages/coenx-video/src/model/validate-collider2d-v2.ts`
- `packages/coenx-video/src/model/validate-constraints-v2.ts`
- `packages/coenx-video/src/model/validate-physics-v2-utils.ts`
- `packages/coenx-video/src/model/validate-physics2d-v2.ts`
- `packages/coenx-video/src/model/validate-physics3d-v2.ts`
- `packages/coenx-video/src/model/validate-private-verification-v2.ts`
- `packages/coenx-video/src/model/validate-public-composition-v2.ts`
- `packages/coenx-video/src/model/validate-scene-v2-domain.ts`
- `packages/coenx-video/src/model/verification-v2.ts`

Modified:

- `packages/coenx-video/src/model/types-v2.ts`
- `packages/coenx-video/src/model/scene-graph-v2-validation.ts`

New tests:

- `packages/coenx-video/test/scene-graph-v2-physics.test.ts`
- `packages/coenx-video/test/scene-graph-v2-validation-edge-cases.test.ts`
- `packages/coenx-video/test/verification-v2.test.ts`

### Implemented schema/validation groundwork

- Constraints represented: attach, align, follow, pin, look-at, distance, spring, path-follow, layout.
- Scene-local root-to-leaf `NodeAddressV2` references are used for nested groups/prefabs instead of assuming global node IDs.
- 2D bodies: static/dynamic/kinematic. 2D colliders: circle, box, capsule, polygon, segment, chain. Joints: distance, revolute, prismatic, weld, wheel, motor.
- 3D collider declarations: sphere, cuboid, capsule, cylinder, cone, convex hull. Joint declarations: fixed, spherical, revolute, prismatic, rope, spring.
- SI quantities are used with explicit `stageUnitsPerMeter` (2D) and `worldUnitsPerMeter` (3D) scales. Runtime coordinate conversion is not wired.
- Private verification schema includes artifact/composition hashes, lifecycle/gate statuses, traces, engine build/environment data, and test/physics diagnostics.
- Public composition validation recursively rejects private verification fields and is called from scene graph validation.

This is only schema and validation groundwork. It is not a solver or runtime.

## 6. Verification at this checkpoint

Run commands from `packages/coenx-video` with `/home/ababado/.bun/bin/bun`:

| Check                              | Actual result                              |
| ---------------------------------- | ------------------------------------------ |
| Three focused WIP test files       | **18 passed, 0 failed, 31 expect() calls** |
| `bun run typecheck`                | **PASS**                                   |
| `bun run lint`                     | **PASS**, 0 errors, 1 existing warning     |
| Prettier check on touched TS files | **PASS**                                   |
| `git diff --check`                 | **PASS**                                   |
| Full package `bun test`            | **NOT VERIFIED**                           |

The existing lint warning is `MOLECULES` unused in `scripts/bench-live-physics.ts`. A previous full-package test attempt ended by SIGTERM and its log contains only the Bun startup banner. The 191/696 full-package result in the COX-3.2 evidence is not evidence for this newer working tree.

All changed source and test files are under 300 lines. The longest are `scene-graph-v2-validation.ts` (294 lines) and `scene-graph-v2-physics.test.ts` (295 lines).

## 7. Explicit gaps; do not claim these are done

- The new model modules are not yet exported through a stable public package API. Review the export surface deliberately.
- No constraint solver/evaluator, dependency-cycle ordering, or runtime constraint schedule.
- No canonical Box2D 3.3 adapter or 2D/3D physics runtime integration.
- No mapping from body/collider/joint/constraint state to live scene graph transforms/events.
- SI scale defaults, dimensional validation, tolerance rules, and world/stage conversions need review.
- The planned component schema is not complete.
- Full composition-domain validation, canonical normalization, v1 migration, and CML/typed-builder parity are not complete.
- Private verification records have no durable store, retrieval/authorization API, artifact attachment, retention policy, or publication/rollback gate.
- Convex hull checks are preliminary shape checks, not full engine validation.
- Phase 8 3D runtime scope remains deferred.
- Renderer, Canvas2D/WebGL2 parity, input routing, interaction hit-testing, physics replay, and MP4/browser parity for v2 groups/physics remain later-phase work.

## 8. Backup and Git preservation

The current branch and HEAD were rechecked after the prior connector failure:

- `git status --short --branch` showed branch `task/voice-browser-e2e`.
- HEAD is `5c3c309deed81ca2906005dc0fd64c1469c3bb2c`.
- There are two modified tracked model files and the 16 new COX-3.3 model/test files listed above.
- No staged changes were reported.
- No `.git/index.lock` exists.
- Existing untracked `artifacts/`, `.audit-box2d6/`, and `.audit-box2d7/` are preserved untouched.

A supplemental snapshot exists at:
`/tmp/diveeoi-resume-backup-20261215-001016/checkpoint-cox33/`

It includes the current code/test files, HEAD/status metadata, tracked/staged patches, and SHA-256 manifest. All 23 manifest entries verified. This snapshot intentionally does not contain the 2.4 GB `artifacts/` tree.

Do not use `git add -A`, stage audit output/artifacts, reset, clean, or rewrite existing user changes. Before any further source edits, re-read Git status and create/verify a fresh checkpoint if the working tree has changed.

## 9. Next engineering steps

1. Review schema semantics, constraints dependency ordering/cycles, and SI scale defaults/conversions.
2. Complete missing component/domain validation and adversarial malformed-input tests.
3. Decide public exports.
4. Build the private verification persistence/authorization and publication-gate flow.
5. Complete COX-3.3 acceptance criteria before checking it.
6. Implement CML and typed-builder parity in COX-3.4.
7. Implement frozen v1 fixtures and explicit migration/round-trip/losslessness tests in COX-3.5.
8. Re-run the full package suite with resource monitoring, followed by typecheck, lint, Prettier, and diff checks.
9. Continue Phases 4–9 only in tracker order; keep Phase 8 explicitly deferred.

## 10. Additional queued Targeted Learning request

The HCM dashboard supplied a user-authored note requesting that remaining TODOs be completed, then Targeted Learning be audited/fixed, new books ingested and embedded, the Arabic Integrated Science book added to the library, and the gates/agent prepared for reliable use. This has not been started in this checkpoint. Inspect the actual source book, library/ingestion pipeline, retrieval/embedding state, and readiness gates before implementing or claiming success.

## 11. Rules for the next agent

- Preserve all user and parallel-agent work.
- Do not claim a runtime capability based on types alone.
- Do not close a task without its acceptance evidence.
- Keep public artifacts free of private prompts, user/session IDs, host paths, credentials, internal traces, and verification metadata.
- Keep normal filesystem paths separate from Coenx artifact IDs.
- Check memory/process pressure before expensive tests and builds.
- Use targeted file staging only after review; commits must be authored as Abdou, and no commit is required just to make this handoff useful.
