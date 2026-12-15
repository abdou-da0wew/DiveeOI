# COX-3.3 schema and validation checkpoint — WIP

| Field              | Value                                                                 |
| ------------------ | --------------------------------------------------------------------- |
| Date               | 2026-12-15 (Africa/Cairo)                                             |
| Status             | WORK IN PROGRESS — not an acceptance/closure record                   |
| Repository         | `/home/ababado/DiveeOI-ai-learning-update`                            |
| Branch / HEAD      | `task/voice-browser-e2e` / `5c3c309deed81ca2906005dc0fd64c1469c3bb2c` |
| Parent deliverable | COX-3.2 completed and committed as `5c3c309`                          |

## Purpose

Record the actual COX-3.3 implementation checkpoint so another agent can continue without treating schema work as a completed runtime feature. COX-3.3 remains unchecked in the execution tracker. The current work introduces versioned schema and validation building blocks for constraints, 2D/3D physics, and private verification records. It does not implement a physics solver, runtime constraint evaluation, persistent verification storage, or publication orchestration.

## Current implementation inventory

New model modules:

- `src/model/constraints-v2.ts`
- `src/model/physics-v2.ts`
- `src/model/physics3d-v2.ts`
- `src/model/scene-graph-v2-addresses.ts`
- `src/model/validate-collider2d-v2.ts`
- `src/model/validate-constraints-v2.ts`
- `src/model/validate-physics-v2-utils.ts`
- `src/model/validate-physics2d-v2.ts`
- `src/model/validate-physics3d-v2.ts`
- `src/model/validate-private-verification-v2.ts`
- `src/model/validate-public-composition-v2.ts`
- `src/model/validate-scene-v2-domain.ts`
- `src/model/verification-v2.ts`

Modified model modules:

- `src/model/types-v2.ts`
- `src/model/scene-graph-v2-validation.ts`

New focused test files:

- `test/scene-graph-v2-physics.test.ts`
- `test/scene-graph-v2-validation-edge-cases.test.ts`
- `test/verification-v2.test.ts`

All touched source/test files are below the package's 300-line limit (the existing scene graph validator is 294 lines; the new physics test is 295 lines).

## What the current schema covers

### Constraints

The schema currently defines attach, align, follow, pin, look-at, distance, spring, path-follow, and layout constraints. Node references use scene-local root-to-leaf `NodeAddressV2` paths rather than assuming globally unique node IDs. A world-position target is also represented.

Validation includes address resolution and checks for self-targeting/cross-scene references, malformed path-follow references, and invalid joint axes where applicable. This is validation of the declared contract, not a running constraint solver. Dependency ordering, cycle detection, iterative solving, runtime scheduling, and convergence behavior remain open.

### 2D physics

The schema includes static/dynamic/kinematic bodies; circle, box, capsule, polygon, segment, and chain colliders; collision filters and material/density properties; and distance, revolute, prismatic, weld, wheel, and motor joints.

The schema is expressed in SI units with an explicit `stageUnitsPerMeter` conversion scale. Fields describe SI quantities such as meters, kilograms, meters per second, meters per second squared, and radians. The conversion is not yet wired into renderer/world transforms or a canonical physics adapter. Defaults and validation semantics for unit scales still need a design review.

Current validation exercises collider dimensions/geometry, convex polygon requirements, chain restrictions, segment behavior, collision filters, body/joint references, and selected malformed combinations. Chain colliders are static-body-only; two-sided segment colliders are permitted on dynamic bodies.

### 3D physics

The schema describes sphere, cuboid, capsule, cylinder, cone, and convex-hull colliders, plus fixed, spherical, revolute, prismatic, rope, and spring joints. It uses an explicit `worldUnitsPerMeter` conversion scale and SI quantity semantics.

This is a schema/validation contract only. It does not provide 3D physics runtime support. Convex-hull validation checks uniqueness and non-zero 3D volume; it is not a substitute for the eventual engine's full collision-hull validation. Current tests also require a 3D physics binding target to be a `mesh3d` node.

Phase 8's broader 3D extension scope remains deferred; do not infer it is now implemented.

### Private verification boundary

`PrivateVerificationRecordV2` models artifact/composition hashes, lifecycle and gate status, traces, engine builds, environment details, test-run data, and physics diagnostics. The private validator enforces private visibility, expected record states, and hash/reference formats.

The public-composition guard recursively scans composition JSON and rejects private verification fields. The guard is called from `validateSceneGraphV2`. This is a schema boundary/validation guard, not a durable private record store: no database persistence, retrieval API, artifact attachment flow, retention policy, authorization layer, or atomic publication gate has been implemented here.

## Verification performed at this checkpoint

Commands were run from `packages/coenx-video` using the repository-local Bun binary:

| Check                                                       | Result                                             |
| ----------------------------------------------------------- | -------------------------------------------------- |
| Focused tests: physics, validation edge cases, verification | **PASS — 18 tests, 31 expect() calls, 0 failures** |
| Package typecheck (`bun run typecheck`)                     | **PASS**                                           |
| Package lint (`bun run lint`)                               | **PASS — 0 errors, 1 existing warning**            |
| Prettier check on all touched TypeScript files              | **PASS**                                           |
| `git diff --check`                                          | **PASS**                                           |
| Full package test suite                                     | **NOT VERIFIED**                                   |

The sole lint warning is the existing unused `MOLECULES` variable in `scripts/bench-live-physics.ts`; it is unrelated to these changes.

A previous full-package test invocation was terminated by SIGTERM. Its log, `/tmp/coenx-package-tests-20261215-cox33-wip.log`, contains only Bun's startup banner (`bun test v1.4.5`) and no test results. It must not be reported as either a passing or a failing assertion suite. The earlier 191 tests / 696 assertions result belongs to the committed COX-3.2 checkpoint, not this COX-3.3 working tree.

## Integration and acceptance gaps

1. The new constraint/physics/verification model modules are not yet exposed as a stable public package API. The current package entry point still exports the existing scene-graph resolver/validator surface only. Review and deliberately add the correct exports when the schema is ready.
2. There is no constraint evaluator/solver, ordering model, dependency-cycle detection, or runtime scheduling.
3. There is no canonical Box2D 3.3 adapter. Phase 2 selected `box2d3-wasm@7.0.1` for Phase 5 integration; this schema work does not integrate it.
4. Body, collider, joint, constraint, group, and prefab semantics are not mapped into live simulation transforms/events.
5. SI unit conversions are not connected to stage/world coordinates. Review scale defaults, dimensional meaning, tolerances, and conversion tests.
6. The component schema/field mapping in the Phase 3 plan is not fully implemented.
7. Full v2 semantic composition validation, canonical normalization, v1 migration, and parity with CML/typed builders remain open.
8. Private verification metadata has no persistent store, retrieval/authorization API, artifact attachment, retention, or publication/rollback gate.
9. More adversarial tests are needed for malformed runtime input, bounds, cross-references, deeply nested public payloads, and solver/adapter integration.
10. 3D schema declarations do not close or authorize Phase 8 runtime scope.

## Git and preservation snapshot

- Branch: `task/voice-browser-e2e`
- HEAD: `5c3c309deed81ca2906005dc0fd64c1469c3bb2c` (`feat(coenx): add hierarchical scene graph and prefabs`)
- No staged changes were present.
- `.git/index.lock` was absent.
- Two tracked files are modified; the 13 new model modules and 3 new test files listed above are untracked.
- Existing `artifacts/`, `.audit-box2d6/`, and `.audit-box2d7/` remain untracked and were not copied, staged, changed, or deleted.
- Supplemental backup: `/tmp/diveeoi-resume-backup-20261215-001016/checkpoint-cox33/`. It contains the source/test checkpoint, HEAD/status metadata, tracked and staged patches, and a SHA-256 manifest. All 23 entries in that manifest verified successfully.

Do not stage everything, delete the audit trees, or treat this supplemental source snapshot as a complete copy of the 2.4 GB `artifacts/` directory.

## Recommended next sequence

1. Review constraint ordering/cycles and the dimensional semantics/defaults of both unit scales.
2. Complete component schema and full composition-domain validation; make malformed raw values fail with structured issues rather than raw exceptions.
3. Decide and add the intended public API exports.
4. Add persistence and authorization boundaries for private verification records, including artifact binding and publication/rollback semantics.
5. Integrate CML and typed builders under COX-3.4.
6. Add immutable legacy v1 fixtures and migration/round-trip/losslessness coverage under COX-3.5.
7. Run the full package suite in a resource-aware manner, then typecheck, lint, Prettier, and diff checks again. Only then consider checking COX-3.3.
8. Keep Canvas/MP4/browser runtime integration in Phases 4/5 and the cross-platform release gates in Phases 7/9.

## Additional queued instruction from the HCM dashboard

A user-authored dashboard note also requests that, after the current Coenx tasks are handled, the remaining TODOs be completed, Targeted Learning be audited/fixed, additional books be ingested and embedded, the Arabic Integrated Science book be added to the library, and the Targeted Learning gates/agent be made ready for reliable use. This is queued scope, not completed work. The source book, ingestion inputs, current library state, and acceptance gates must be inspected before making any claim about book availability or readiness.
