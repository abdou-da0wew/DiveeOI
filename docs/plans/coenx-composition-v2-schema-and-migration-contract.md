# Coenx composition schema v2 and v1 migration contract

**Phase task:** COX-3.1
**Status:** Design accepted; implementation is deliberately deferred to COX-3.2–3.5.
**Current wire schema:** composition version 1.
**Target wire schema:** composition version 2.
**Container format:** `.coenx4`, manifest version 4; independent of the composition schema version.

## 1. Purpose and scope

This contract defines how Coenx evolves its serialized composition model from v1 to v2 without silently changing the meaning of existing projects. It establishes a single version-dispatch and migration boundary, typed version-specific models, validation order, compatibility guarantees, error behavior, rollout sequencing and test obligations.

This document does not implement v2, choose its complete scene-tree shape, or define the exact fields for groups, prefabs, constraints, joints or verification metadata. Those are the explicit deliverables of COX-3.2 and COX-3.3. COX-3.4 will align CML and typed builder output with the agreed v2 model. COX-3.5 will implement and test migration against frozen v1 fixtures. The v2 structure must be finalized by those tasks before a migration function is written.

The key rule is: **deserialize and normalize once at the boundary; validate and execute only one canonical in-memory version.** Renderers, the player, exporters and physics code must not each contain their own v1/v2 compatibility logic.

## 2. Current v1 contract inventory

The current `VideoComposition` interface in `packages/coenx-video/src/model/types.ts` is a literal `version: 1` object with these top-level fields:

| Field          | Current meaning                                                                                                                                                                                          |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`      | Composition schema discriminator; exactly `1`.                                                                                                                                                           |
| `id`, `title`  | Stable composition identity and display title.                                                                                                                                                           |
| `stage`        | Width, height, fps and optional background.                                                                                                                                                              |
| `scenes`       | Ordered scene array. Each scene currently owns a flat ordered `nodes` array, duration/background, path/clip/mask/paint resources, interactions, optional 3D camera/lights, 2D/3D physics and transition. |
| `audio`        | Ordered audio clips with source, kind, start/duration frames, trim, volume, loop and fades.                                                                                                              |
| `initialState` | Scalar state values for interactions.                                                                                                                                                                    |
| `timeline`     | Ordered frame-addressed interaction events.                                                                                                                                                              |
| `assets`       | Asset-key to source-reference map.                                                                                                                                                                       |
| `fonts`        | Custom font family/source declarations.                                                                                                                                                                  |
| `provenance`   | General/education mode, learning citations and optional objective.                                                                                                                                       |

The v1 scene graph is flat: each `Scene.nodes` array contains `VisualNode` records with globally interpreted IDs. Node types currently include rect, ellipse, path, line, text, image, video, button, input, select and mesh3d. Node base data includes geometry, transforms, visibility, z-index, clipping/masking references, effects, typography and animations. Scene resource references, interactions, timeline actions, audio references and asset keys are validated against the relevant ID sets.

The current v1 shape also includes existing paint/path/mask resource structures, interactive action expressions, 2D physics bodies and 3D physics bodies. These nested objects are part of the compatibility surface even where later v2 work changes their ownership or representation. The migration must not reduce them to rendered output or omit them because one backend does not currently consume them.

The current implementation hard-codes v1 in three important places:

- `VideoComposition.version` is `1` in the TypeScript interface.
- `createComposition()` in `src/authoring/composition.ts` writes `version: 1`.
- `validateComposition()` in `src/model/validate.ts` rejects any version other than `1`.

Additional v1 assumptions exist at JSON read boundaries, especially `src/cli.ts`, `src/runtime/browser-entry.ts`, `src/container/browser.ts` and `src/container/pack.ts`. These must converge on the one normalization API during COX-3.5.

## 3. Keep version domains separate

There are three different things called a version in this product. They must never be conflated:

1. **Composition schema version:** top-level `composition.version`. Current value is `1`; target is `2`. This version controls the shape and semantics of the composition JSON.
2. **Container/manifest version:** `CoenxManifest.version` in `coenx.json`. `.coenx4` currently uses container version `4`. It controls the zip/package envelope, manifest and embedded-player contract, not the object model inside `composition.json`.
3. **Authoring-language version:** CML markup/styles/script parsing and compilation contract. `CmlProjectSource` currently has `markup`, optional `styles` and optional `script`; it is not a serialized `VideoComposition` and has no `composition.version` field of its own.

A v2 composition inside an otherwise unchanged `.coenx4` container does not automatically require container version 5. A container version bump is a separate decision and is allowed only when the archive/manifest/player envelope itself changes incompatibly. Likewise, a future CML syntax revision must be specified independently from composition v2.

## 4. Versioned type model

The v1 interface must become an explicit frozen type, rather than being overwritten when v2 is introduced:

```ts
interface VideoCompositionV1 {
  version: 1
  // Exact existing v1 fields and nested v1 types.
}
```

The finalized v2 model is a distinct `VideoCompositionV2` with `version: 2`. It must not reuse a v1 type by changing the version literal while leaving changed scene/node semantics implicit. Nested types that change shape between versions must also be version-specific (for example `SceneV1` and `SceneV2`, and corresponding node/resource types when required).

The model should expose explicit wire and canonical distinctions:

- `SerializedVideoComposition` is the union of supported wire versions (`VideoCompositionV1 | VideoCompositionV2`) once v2 exists.
- `VideoCompositionV2` is the canonical current in-memory composition after the migration rollout.
- `UnknownCompositionInput` is `unknown`, not a type assertion from `JSON.parse`.
- `VideoComposition` may remain an alias during the staged v2 implementation, but its meaning must be unambiguous and documented. Once the v2 rollout completes, the unqualified alias should name the canonical latest model, not a version union that forces every renderer to branch.

Do not add provisional v2 fields to `VideoCompositionV1`, and do not use `as VideoComposition` to bypass version parsing. A v1 fixture must continue to type-check against the frozen v1 model.

## 5. Migration API and direction

The implementation should provide one pure version-normalization entry point, with names finalized during COX-3.5 but a contract equivalent to:

```ts
function migrateCompositionToLatest(input: unknown): VideoCompositionV2
```

Its behavior is fixed:

1. Check that input is a non-null object with an own, numeric, integer `version` discriminator before reading nested schema fields.
2. Dispatch by exact supported version. Do not infer a missing version from field shape and do not silently assume v1.
3. Parse/validate the version-specific structural shape before applying that version's migration.
4. Apply one explicit migration at a time (`v1 -> v2`). Future versions must add `v2 -> v3`, and the dispatcher composes the chain in order. Do not create hidden `v1 -> v3` shortcuts.
5. Validate the canonical latest result with the normal semantic/resource validator before returning it.
6. Return a fresh object when a migration changes structure. The input object and all caller-owned nested data must remain unchanged.
7. For an already-latest input, return a validated canonical value without changing semantics. An implementation may clone defensively, but that choice must be consistent and must not expose mutable aliases that can alter caller data unexpectedly.

Migration is synchronous, deterministic, pure and filesystem/network independent. It must not resolve assets, copy media, load fonts, initialize a physics engine, generate random IDs, use current time or depend on runtime platform. Asset materialization and project-root path checks happen after normalization in their existing pipeline stages.

Migration must be lossless for all v1 semantics. It may move or rename data only according to an explicit field mapping approved in the v2 schema contract. It must preserve IDs and references, array order where order is meaningful, animation frame/keyframe values, scene durations, timing units, asset keys/source references, audio trim/fade settings, paint definitions, path/mask resources, interaction trigger/action ordering, timeline events, 2D/3D physics values and learning provenance. It must not silently drop a feature just because a current renderer ignores it.

No reverse `v2 -> v1` migration is promised. A downgrade/export tool may be added later as an explicit, lossy operation with its own report; it is not part of this contract.

## 6. Validation order and runtime boundary

The normalization boundary must sit between untrusted serialized input and the existing canonical model validator:

```text
bytes / unknown JSON
        |
        v
parse JSON (syntax only)
        |
        v
inspect top-level version + version-specific structural validation
        |
        v
migrate supported old version(s) to latest
        |
        v
canonical semantic/resource validation (render profile, IDs, refs, limits)
        |
        v
canonical VideoCompositionV2
        |
        +--> preview / browser player / standard render / native render
        +--> interactive compile / package
        +--> server tool / agent verification
```

The renderer-facing `validateComposition()` should accept only the canonical model after the migration rollout. It must not become a permanent union-version validator. If useful for diagnostics, expose separate version-specific structural validators, such as `validateCompositionV1Shape`, but keep those internal to the migration boundary.

Version errors and schema errors must be distinguishable. The public error should report the supplied version and supported versions without echoing arbitrary untrusted payloads. Invalid/missing versions, unsupported future versions, malformed v1 objects, failed migration invariants and semantically invalid latest objects should not collapse into a generic JSON parse error.

## 7. Required ingress and egress coverage

COX-3.5 must move every serialized composition ingress path to the normalization API. At minimum:

| Boundary                                     | Current behavior                                                                         | Required v2 behavior                                                                                                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI JSON `validate` / `render`               | `JSON.parse` asserted as `VideoComposition`                                              | Parse as unknown, normalize, validate, then execute.                                                                                                        |
| Interactive browser `composition.json` fetch | Fetch + cast to v1 type                                                                  | Normalize before `mountInteractivePlayer`; show a bounded actionable error on failure.                                                                      |
| `.coenx4` browser reader                     | Parses JSON and hard-rejects `version !== 1`                                             | Validate independent container version, normalize embedded composition, return canonical latest model.                                                      |
| `.coenx4` unpack/validation                  | Parses JSON and calls validator directly                                                 | Normalize before composition validation; never mistake manifest v4 for composition v4.                                                                      |
| `packCoenx()`                                | Accepts canonical `VideoComposition` and writes it into composition.json + inline player | Accept canonical latest only, write latest schema, and ensure the standalone HTML payload and `composition.json` represent the same normalized composition. |
| Server Coenx video tools                     | Receive object and call validator                                                        | Treat tool input as untrusted; normalize before the shared validator and tool execution.                                                                    |
| Preview / standard / native renderer         | Call `validateComposition` then render                                                   | Accept canonical latest internal model only; no per-backend migrations.                                                                                     |
| CML compiler                                 | Compiles CML into `VideoComposition` through `createComposition`                         | Compile source language directly into latest canonical model. CML does not masquerade as a v1 serialized JSON document.                                     |
| Typed authoring builder                      | `createComposition()` writes version 1                                                   | Build latest canonical schema; explicit legacy constructors may be provided only if needed for fixtures/tools.                                              |
| Interactive project compiler                 | Clones input and emits composition.json                                                  | Accept canonical latest model and emit latest schema consistently.                                                                                          |

The `.coenx4` `coenx.json` manifest version remains `4` unless the container contract separately changes. Both the standalone inline composition and the external `composition.json` entry must be normalized and validated under the same composition schema rules.

## 8. v1 to v2 mapping rules

COX-3.2 and COX-3.3 define the target model; COX-3.5 then writes the concrete mapping table. The mapping must contain one row per changed field/path with:

- v1 source path and type;
- v2 destination path and type;
- transformation/default rule, if any;
- reference-rewrite rule for IDs/links;
- whether the mapping is lossless;
- invariant and fixture proving equivalence.

For fields unchanged in shape and meaning, the contract is explicit identity-copy. For fields moved into new scene/group/prefab/constraint ownership, the mapping must specify ownership and reference semantics. Missing optional v1 fields may receive a default only when the v2 schema defines that default as semantically identical to current v1 runtime behavior. A default must not be invented for required fields or use a random ID.

Node/group migration must preserve render order and effective transforms. If v2 introduces a hierarchy, the v1 flat node list must migrate to a deterministic tree/order which renders identically: same IDs, effective world transforms, z-order, clipping/masking scope, opacity/effects order and hit-test behavior. The precise default hierarchy/root container is an explicit COX-3.2 decision, not something the migration implementation may guess.

If v2 moves physics or joints to a constraint graph, migration must preserve all v1 2D/3D body IDs and properties and must define deterministic joint anchor/body references. Since v1 does not currently store 2D or 3D joints, no migration may fabricate joints to make old scenes fit the new engine. Verification metadata must be absent or marked as not yet evaluated, never manufactured as a passing result.

## 9. Compatibility and rollout policy

The upgrade must be staged so each commit remains understandable and the current v1 runtime does not begin emitting data it cannot read:

1. **COX-3.1 (this task):** approve version/type/migration/validation/compatibility contract only. No runtime format change.
2. **COX-3.2–3.3:** design and implement the v2 scene graph features and update the canonical type model while keeping a compatibility path for the v1 fixtures.
3. **COX-3.4:** make CML compiler and typed builder construct the same canonical v2 model; no parallel, subtly different authoring-only model.
4. **COX-3.5:** implement the version dispatcher and pure v1-to-v2 migration, freeze v1 fixtures, validate every migrated fixture and run render/interaction/physics equivalence checks. Then route all ingress paths through the normalizer and only then switch canonical authoring/export output to v2.

During the staged transition, v1 remains readable. Once v2 emission is enabled, every reader in the shipped app, server, CLI, browser player and container must understand v2. The release must not emit v2 from one writer while an active first-party reader still rejects it.

The migration policy is forward-read/current-write: readers accept supported older versions and normalize them; writers emit the latest supported version. Readers reject unknown future versions rather than trying to downgrade or partially interpret them. Do not promise that old binaries can read v2 documents.

## 10. COX-3.5 acceptance test matrix

The eventual implementation is not accepted until all of these pass:

1. Frozen real-world v1 fixtures from existing tests, CLI examples, CML output, generated interactive projects and `.coenx4` contents parse as v1 and migrate to v2.
2. Every v1 fixture migrates deterministically: repeated migration produces byte/structurally identical canonical objects (timestamps/order-independent where JSON key order is not semantic) and does not mutate input.
3. Migration preserves IDs and resolves every scene, node, path, clip, mask, paint, audio, asset, font, interaction and timeline reference.
4. Golden render parity checks compare representative v1 and migrated-v2 compositions at fixed frames. Pixel tolerance is defined per backend; no silent missing nodes, assets, animations or effects.
5. Interactive parity compares initial state, event ordering, scene jumps, input bindings, feedback and emitted events.
6. Physics parity compares body/joint definitions, fixed-step poses and deterministic replay hashes where the source fixture includes physics. Do not conflate engine snapshots with the durable migration format.
7. A v2 document remains unchanged through parse/normalize; no migration is run again or applied twice.
8. Missing, malformed, string, fractional, negative, zero and unsupported future versions fail with deterministic actionable errors. A malformed v1 payload cannot be accepted by permissive v2 defaults.
9. `.coenx4` container version 4 and `coenx.json` manifest are independently validated; valid v1 and v2 composition payloads are tested inside the supported container envelope.
10. The CLI, browser entry, container reader/validator, server tool, builder and CML compiler all exercise the same normalization contract; no raw `JSON.parse(...) as VideoComposition` ingress remains.
11. Latest-write behavior is tested: CML, builder, interactive compiler and pack output use the latest canonical schema after the v2 rollout, while frozen legacy fixtures remain v1 on disk.
12. Package typecheck, full tests, generated docs/API inventory checks and formatting pass.

## 11. Risks and explicit non-goals

- This contract does not authorize changing `CONTAINER_VERSION = 4`.
- This task does not add the actual v2 tree/groups/prefabs/constraints schema; that belongs to COX-3.2 and COX-3.3.
- This task does not switch the live runtime or Box2D physics adapter; canonical Box2D integration is Phase 5.
- This task does not add lossy v2-to-v1 export, implicit version inference, remote schema loading or runtime network dependencies.
- Do not remove or rewrite the existing v1 fixtures after migration. Keep them as permanent compatibility fixtures.
- Do not add schema migration to renderer, canvas painter, physics solver or audio graph code. Migrate once at ingress.

## 12. Implementation exit gate for COX-3.1

COX-3.1 is complete when this contract is reviewed into the execution plan, the version domains and normalization boundary are unambiguous, all current v1 serialized fields and ingress points are inventoried, and COX-3.2/3.3 know which schema decisions they must finalize before COX-3.5 can write the migration. No source-code migration is expected in this task.

## 13. COX-3.3 schema checkpoint — 2026-12-15 (WIP, not accepted)

The current COX-3.3 implementation has begun to materialize the constraint, physics, and private-verification portions of the v2 contract. This section records the draft shape so downstream work can review it; it does not close COX-3.3 or authorize treating the draft as a stable external API.

- Constraints are modeled as attach, align, follow, pin, look-at, distance, spring, path-follow, and layout variants. Node references use scene-local root-to-leaf addresses so nested groups and prefab expansions do not rely on globally unique visual-node IDs.
- 2D physics declarations cover static/dynamic/kinematic bodies; circle, box, capsule, polygon, segment, and chain colliders; collision filters/material properties; and distance, revolute, prismatic, weld, wheel, and motor joints.
- 3D declarations cover sphere, cuboid, capsule, cylinder, cone, and convex-hull colliders plus fixed, spherical, revolute, prismatic, rope, and spring joints. This is a type/validation contract only and does not close the deferred Phase 8 3D runtime scope.
- Quantities use SI semantics with explicit `stageUnitsPerMeter` and `worldUnitsPerMeter` conversion scales. The actual stage/world conversion, defaults, dimensional bounds, and tolerance rules still require review and runtime wiring.
- A private verification record models artifact/composition hashes, gate/lifecycle state, trace references, engine/environment data, test-run data, and physics diagnostics. Public composition validation rejects embedded private verification fields.

Current focused validation: 18 tests / 31 assertions pass. Package typecheck, lint (zero errors; one existing unused `MOLECULES` warning), Prettier, and `git diff --check` pass. The full package suite is not verified for this working tree; the attempted invocation was interrupted and its log contains only the Bun startup banner.

Still missing: constraint dependency ordering/cycle detection and solver; physics adapter/runtime and scene-transform mapping; public export review; full composition-domain validation and component schema; correct SI conversion semantics; persistent private-verification storage and authorization; artifact binding and atomic publication/rollback; CML/typed-builder parity; and frozen-v1 migration/round-trip coverage. See `docs/plans/evidence/coenx-phase3-cox33-schema-validation-wip-2026-12-15.md`. Keep COX-3.3 unchecked until its full acceptance gate passes.
