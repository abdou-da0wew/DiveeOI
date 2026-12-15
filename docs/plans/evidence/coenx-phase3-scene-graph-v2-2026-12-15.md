# Phase 3.2 — Hierarchical groups and reusable prefabs

**Recorded:** 2026-12-15 (Africa/Cairo)
**Task:** COX-3.2
**Status:** PASS — structural model, validation, prefab resolution and focused integration-boundary tests
**Design contract:** docs/plans/coenx-hierarchical-groups-and-prefabs-v2.md
**Schema migration contract:** docs/plans/coenx-composition-v2-schema-and-migration-contract.md

## Implemented

- Added versioned VideoCompositionV2, SceneV2, GroupNodeV2, PrefabDefinitionV2, PrefabInstanceNodeV2, typed parameter/binding types, stable NodeAddressV2, and renderer-neutral resolved group/visual nodes.
- Group nodes preserve ordered children, local transforms, opacity, visibility, z-index, clipping, masking and effects. Node IDs are unique among siblings; descendant identity uses the scene ID plus a stable root-to-leaf path.
- Prefab definitions support typed string/finite-number/boolean parameters, defaults, property allowlists, visual-node path bindings through groups, nested prefab references and independent resource namespaces.
- Structural validation enforces valid IDs, sibling uniqueness, 32-level group depth, 16-level prefab dependency depth, at most 512 prefab definitions, 5,000 siblings and 50,000 declared graph nodes.
- Prefab validation checks reference existence, cycles, parameter declarations/defaults/instance values, binding target paths, property compatibility and duplicate bindings.
- Scene and prefab resource scopes reuse the existing path, clip-path, mask and paint validators. Validation includes resource references on nested group and prefab-instance wrappers and rejects malformed resource collections rather than dereferencing malformed mask arrays.
- Group and prefab-instance effect chains use the shared bounded effect vocabulary and per-effect parameter limits.
- resolveSceneGraphV2 expands instances in stable source order, applies bindings to cloned templates, retains group wrappers and local resource scope, assigns stable path addresses and enforces a 20,000-node expansion ceiling.
- Resolved visuals, transforms, effect arrays and prefab resources are detached from the source input. A caller mutating the resolved result cannot mutate the authored scene or prefab definitions.
- Exported the v2 model and structural resolver from the Coenx package entry point.

## Verification

| Check | Result |
|---|---:|
| Focused scene-graph tests | 8 passed, 0 failed |
| Focused assertions | 40 |
| Full @diveeoi/coenx-video package suite | 191 passed, 0 failed |
| Full package assertions | 696 |
| Package typecheck (bun run typecheck) | PASS |
| Package lint (bun run lint) | PASS, 0 errors |
| Prettier on changed TypeScript files | PASS |
| git diff --check | PASS |

Lint retains one unrelated, pre-existing warning: unused MOLECULES in scripts/bench-live-physics.ts. The new v2 code introduces no lint warnings.

The full package test command was run from packages/coenx-video on Bun 1.4.5. Its output is retained outside the repository at /tmp/coenx-package-tests-20261215-phase32.log.

## Deliberate boundaries

This closes the Phase 3.2 schema/model deliverable only. It does not claim the runtime feature is complete.

Still open in later tasks:

- COX-3.3: constraints, physics bodies/colliders/joints and verification metadata.
- COX-3.4: CML and typed-builder alignment.
- COX-3.5: frozen-v1-fixture migration and compatibility validation.
- Phase 4: Canvas/SVG renderer consumption, affine transform composition, group compositing, clipping/masks/effects, hit testing and browser input.
- Phase 5: stable address mapping for physics, snapshots/replay and browser/MP4 parity.
- Full v2 composition semantic validation for interactions, timeline, assets/fonts, audio, physics references, 3D data and render-profile budgets must be implemented at the canonical normalization/validation boundary after COX-3.3 defines those structures.
- Group effect parameter bounds are checked here; the eventual renderer must enforce the offscreen surface budget after computing the group's rendered bounds.

Do not use this evidence as proof that Canvas, MP4, CML or the app viewer already renders hierarchical groups/prefabs.
