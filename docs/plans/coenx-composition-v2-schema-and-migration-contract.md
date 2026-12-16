# Coenx composition schema v2 and v1 migration contract

**Phase tasks:** COX-3.1–3.5
**Status:** Implemented and accepted on 2026-12-16; see the dated acceptance evidence.
**Current canonical wire schema:** composition version 2; supported version-1 inputs normalize at ingress.
**Legacy wire schema:** composition version 1 remains readable through explicit migration and compatibility APIs.
**Container format:** .coenx4, manifest version 4; independent of the composition schema version.

## 1. Purpose and scope

This contract defines how Coenx evolves its serialized composition model from v1 to v2 without silently changing the meaning of existing projects. It establishes a single version-dispatch and migration boundary, typed version-specific models, validation order, compatibility guarantees, error behavior, rollout sequencing and test obligations.

This document records the implemented v2 model and accepted v1-to-v2 rollout across COX-3.2–3.5: recursive groups/prefabs, constraints and scene-local references, 2D/3D physics declarations, private verification metadata, aligned CML/typed authoring, explicit migration, normalization at serialized ingress boundaries, and latest-version writers. Native v2 solver/renderer integration is not part of Phase 3; the current player/MP4 pipeline uses a guarded projection to the existing v1 runtime and rejects unsupported v2 features.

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

| Boundary | Implemented behavior | Acceptance evidence / boundary |
| --- | --- | --- |
| CLI JSON validate/render | Parse as unknown, normalize through migrateCompositionToLatest, validate V2; render requests the guarded V1 runtime projection at the renderer boundary. | packages/coenx-video/src/cli.ts; migration and runtime-projection tests. |
| Interactive browser composition.json fetch | Fetch serialized input, normalize to V2, then use the explicit runtime compatibility projection before mounting the current player. | src/runtime/browser-entry.ts; test/interactive-browser.test.ts Canvas/SVG browser smokes. |
| .coenx4 browser reader | Validate independent container manifest, normalize embedded composition and return V2. | src/container/browser.ts; test/container-browser.test.ts. |
| .coenx4 unpack / validation | Normalize embedded composition before V2 validation; manifest version 4 remains independent. | src/container/pack.ts; test/container.test.ts. |
| packCoenx() | Normalize supported legacy input and write V2 to composition.json; native V2 remains V2. Standalone player only receives guarded supported runtime subset. | test/container.test.ts; v1-to-v2 and native-v2 round-trip cases. |
| Server / DB Coenx tools | Normalize CML/JSON input, validate V2; .coenx4 keeps V2, MP4 rendering uses guarded V1 runtime projection. | packages/server/src/tool/coenx-video.ts, packages/db/src/tool/coenx-video.ts; DB tool tests; server package typecheck. |
| Preview / standard / native renderer | Canonical inputs normalize before runtime adapters. Current renderer/solver executes V1 semantics through toLegacyRuntimeComposition; unsupported V2-only features fail closed. | src/model/to-legacy-runtime-v1.ts; test/runtime-projection-v2.test.ts. Native V2 renderer/solver remains later-phase work. |
| CML compiler | Default compileCmlProject() returns V2 for v2, v1 and unversioned dialects; legacy compiler remains explicit. | src/format/compiler-latest.ts; test/latest-authoring-api.test.ts. |
| Typed authoring builder | Default createComposition() returns V2; explicit createCompositionV1() remains for legacy consumers. | src/authoring/composition.ts; test/latest-authoring-api.test.ts. |
| Interactive project compiler | Accept V1/V2 serialized input, normalize and validate V2, check runtime compatibility, and write V2 composition.json. | src/compiler/interactive.ts; test/interactive-compiler-v2.test.ts and browser smoke tests. |

The `.coenx4` `coenx.json` manifest version remains `4` unless the container contract separately changes. Both the standalone inline composition and the external `composition.json` entry must be normalized and validated under the same composition schema rules.

## 8. v1 to v2 mapping rules

The following mapping is implemented by migrateCompositionToLatest() and covered by the frozen legacy-physics-demo.json fixture, determinism/non-mutation checks, and guarded runtime projection tests. Unchanged composition and scene properties are deep-copied; physics fields are mapped explicitly:

| V1 source | V2 destination | Transformation / default | Invariant |
| --- | --- | --- | --- |
| Composition identity, title, stage | Same top-level fields | Deep-copy; version becomes 2 and prefabs: [] is materialized. | Identity/title/stage dimensions and fps remain unchanged. |
| Scene identity, duration, background, transition, camera/lights, nodes, path/clip/mask/paint resources | Same V2 scene fields and ordered node collection | Deep-copy; no synthetic group wrappers or ID regeneration. Node references used by physics/constraints become {sceneId, path:[nodeId]}. | IDs and render order stay stable. |
| Audio clips, timeline, assets, fonts, initialState, provenance | Same named V2 fields | Deep-copy maps/arrays/nested data; retain audio trim/fade values and event order. | No source data dropped; public serialization rejects private verification data. |
| 2D scene.physics.bodies[] | V2 2D world/body/collider declarations | Stable body-N and collider-N IDs by source order; nodeId becomes a scene-local address; type, mass, velocity and restitution copied. | Deterministic IDs/references; tested by frozen fixture. |
| 2D stage-space vectors and gravity | SI vectors in V2 physics world | stageUnitsPerMeter: 100; [x,y] maps to [x/100,-y/100]; missing gravity [0,980] stage units/s² maps to [0,-9.8] m/s²; fixed step 1/60 s. | Preserves stage-space scale and screen-down Y convention. |
| 2D collider geometry/materials | V2 collider radius/half-extents/material fields | Circle radius and box half-extents convert from stage units to meters; represented material fields carry through. | Unsupported shapes/settings fail validation or runtime projection. |
| Missing V1 2D body/world defaults | Explicit V2 physics fields | Body defaults: rotation 0, angular velocity 0, gravityScale 1, fixedRotation true, bullet false, allowSleep false. World defaults: allowSleep false, continuousCollision false. | Matches existing V1 runtime behavior; regression-tested. |
| V1 3D world and bodies | V2 3D world/body/collider declarations | worldUnitsPerMeter: 1, fixed step 1/60 s; copy gravity/substeps/bounds, body position/rotation/velocity/material fields and sphere/cuboid dimensions. | Stable IDs and scene-local refs. |
| Missing V1 3D defaults | Explicit V2 physics fields | Rotation [0,0,0], gravityScale 1, CCD false, allowSleep false. | Matches existing V1 runtime behavior; regression-tested. |
| V1 joints / verification outcome | Empty V2 joints / absent verification result | V1 contains no serialized 2D/3D joints and no trusted evaluated verification outcome. | No fabricated joints or passing verification. |

For fields unchanged in shape and meaning, the migration is an identity deep-copy. Missing optional physics fields receive only the explicit defaults above, where prior runtime behavior is established. IDs are deterministic from stable source order; node references use explicit scene-local addresses. Unsupported or ambiguous settings fail validation or the guarded runtime projection instead of being silently dropped.

Node/group migration must preserve render order and effective transforms. If v2 introduces a hierarchy, the v1 flat node list must migrate to a deterministic tree/order which renders identically: same IDs, effective world transforms, z-order, clipping/masking scope, opacity/effects order and hit-test behavior. The precise default hierarchy/root container is an explicit COX-3.2 decision, not something the migration implementation may guess.

If v2 moves physics or joints to a constraint graph, migration must preserve all v1 2D/3D body IDs and properties and must define deterministic joint anchor/body references. Since v1 does not currently store 2D or 3D joints, no migration may fabricate joints to make old scenes fit the new engine. Verification metadata must be absent or marked as not yet evaluated, never manufactured as a passing result.

## 9. Compatibility and rollout policy

The upgrade must be staged so each commit remains understandable and the current v1 runtime does not begin emitting data it cannot read:

1. **COX-3.1 (this task):** approve version/type/migration/validation/compatibility contract only. No runtime format change.
2. **COX-3.2–3.3:** design and implement the v2 scene graph features and update the canonical type model while keeping a compatibility path for the v1 fixtures.
3. **COX-3.4:** make CML compiler and typed builder construct the same canonical v2 model; no parallel, subtly different authoring-only model.
4. **COX-3.5 (accepted 2026-12-16):** pure v1-to-v2 migration, frozen fixtures, ingress normalization, latest-write CML/builder/interactive/container output, version errors and semantic V1-to-V2-to-guarded-V1 compatibility checks are implemented. First-party readers in this checkout accept or normalize V2. Native V2 solver/renderer integration remains a separate later phase.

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
12. Coenx package typecheck, full Coenx tests, server package typecheck, focused DB tool tests, lint and formatting pass. The DB package-wide typecheck attempt reports missing DOM globals from its transitive Coenx browser source graph under the DB package tsconfig; this is recorded as a workspace check limitation, not a passing result.

**2026-12-16 completion record**

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen V1 fixtures, deterministic migration, non-mutation, version errors | PASS | test/composition-migration-v2.test.ts and test/runtime-projection-v2.test.ts |
| IDs/references/order and supported physics semantics | PASS for the represented V1 subset | Exact V1-to-V2-to-guarded-V1 fixture equivalence includes only canonical prefabs: [] and explicit dynamic isStatic: false defaults. |
| Render parity | Compatibility-path evidence only | Browser Canvas/SVG tests load normalized V2 files through the guarded V1 player. No native V2 renderer pixel-parity claim. |
| Interaction parity | PASS for current supported player subset | test/interactive-browser.test.ts exercises existing player state/event/scene behavior after normalization. |
| Physics parity | Definition/default semantic equivalence for frozen V1 fixture | Runtime projection fixture test; no V2 solver or new V2 fixed-step replay is claimed. |
| V2 idempotence and invalid/unsupported version behavior | PASS | test/composition-migration-v2.test.ts and test/latest-authoring-api.test.ts |
| Container v4 vs composition v2, pack v1-to-v2 and v2 round-trip, privacy and runtime-feature guards | PASS | test/container.test.ts and test/container-browser.test.ts |
| CLI/browser/container/DB/server/builder/CML/interactive normalization | PASS in implementation and scoped tests/typechecks | See the §7 table and the evidence document. |
| Latest writes for builder, CML, interactive compiler and pack | PASS | latest-authoring-api.test.ts, interactive-compiler-v2.test.ts, container.test.ts |
| Tests/typechecks/docs/format | PASS for Coenx and server packages; DB package-wide typecheck has a documented DOM-lib configuration limitation | Coenx: 232 tests / 806 assertions; server tsgo --noEmit; DB focused tests 19 / 41 assertions; lint/format results in the acceptance evidence. |

Full commands, logs and runtime boundaries are recorded in docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md.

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
