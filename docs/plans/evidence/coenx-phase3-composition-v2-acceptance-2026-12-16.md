# COX-3.3–3.5 composition v2 implementation and migration acceptance

**Date:** 2026-12-16 (Africa/Cairo)
**Repository:** DiveeOI
**Branch:** task/coenx-phase3-completion
**Base:** 06cb88aa0279c7c248355a125df9d6f95368ee80
**Phase status:** COX-3.1–3.5 accepted; Phase 3 DONE.
**Normative contract:** docs/plans/coenx-composition-v2-schema-and-migration-contract.md

## 1. Accepted result

Composition version 2 is the canonical latest model. Typed authoring (createComposition) and CML compilation (compileCmlProject) now emit V2. Supported V1 inputs remain readable and normalize through migrateCompositionToLatest. Explicit V1 APIs remain for legacy fixtures and compatibility consumers. CLI, browser, container, DB and server boundaries normalize serialized input before validation/execution. The interactive project compiler writes V2 composition.json; .coenx4 manifests remain format version 4.

The implementation covers the Phase 3 data contract, not a new physics or rendering engine. Existing player and MP4 execution use a guarded compatibility projection into the current V1 runtime. V2-only features that runtime cannot execute are rejected rather than silently discarded. There is no native V2 solver or V2 renderer claim in this evidence.

## 2. Schema and validation

- Versioned V2 composition, scenes, recursive groups/prefabs, scene-local node addresses and constraint declarations.
- Constraint validation includes typed references and deterministic dependency ordering; cycles and invalid references reject.
- V2 2D/3D physics world/body/collider/joint declarations carry explicit unit-scale and fixed-step semantics.
- Verification metadata has a private schema/validator and a public-composition privacy guard. A public composition cannot leak private verification records.
- The legacy V1 runtime projection checks values explicitly, including falsy values such as gravityScale=0; unsupported settings fail closed.

## 3. V1 → V2 mapping

Unchanged composition/scene fields are deep-copied under structuredClone; IDs, ordering, visual data, animations, assets, audio trims/fades, fonts, interactions, timeline events, and provenance are retained.

| V1 source | V2 destination | Mapping/default | Invariant |
| --- | --- | --- | --- |
| version 1 composition | version 2 composition | Change discriminator; materialize prefabs: []. | Canonical V2; all other identity/title/stage fields preserved. |
| Flat ordered scene.nodes | Ordered V2 visual nodes | Deep-copy nodes; no synthetic group wrappers; preserve node IDs and order. Scene-local physics/constraint references use { sceneId, path: [nodeId] }. | Stable references and render order. |
| audio, timeline, assets, fonts, initialState, provenance | Same named V2 fields | Deep-copy arrays/maps and nested values; preserve clip trims/fades and event order. | No dropped source data. |
| 2D scene.physics.bodies[] | V2 2D world/body/collider declarations | Stable body-N / collider-N IDs by source order; node ID rewritten to scene-local address; mass/type/velocity/restitution copied. | Deterministic IDs/references. |
| 2D stage-space vectors and gravity | SI coordinates in V2 physics world | stageUnitsPerMeter: 100; [x, y] → [x / 100, -y / 100]; missing legacy gravity [0, 980] → [0, -9.8] m/s²; fixed step 1/60. | Preserves stage-space scale and screen-down Y convention. |
| 2D collider geometry | V2 collider radius / half-extents | Circle radius and box half-extents convert from stage units to meters; supported material properties carry through. | Unsupported shapes/settings are rejected, not silently omitted. |
| Missing legacy 2D defaults | Explicit V2 body/world values | Body: rotation 0, angular velocity 0, gravity scale 1, fixed rotation true, bullet false, allow sleep false. World: allow sleep false, continuous collision false. | Matches existing V1 runtime defaults. |
| 3D world/body declarations | V2 3D world/body/collider declarations | worldUnitsPerMeter: 1, fixed step 1/60; gravity/substeps/bounds and body position/rotation/velocity/material values copied; sphere/cuboid dimensions retain represented meaning. | Stable IDs and scene-local addresses. |
| Missing legacy 3D defaults | Explicit V2 body values | Rotation [0,0,0], gravity scale 1, CCD false, allow sleep false. | Matches existing runtime behavior. |
| V1 joints / verification result | Empty V2 joints / absent verification result | V1 has no serialized joints and no trusted evaluated verification record. | No invented joints or fabricated passing verification. |

A frozen supported V1 fixture migrates deterministically without mutating input. The guarded V2→V1 projection returns the fixture with only the expected canonical additions (prefabs: [] and explicit isStatic: false on dynamic physics bodies).

## 4. Latest-write APIs and ingress matrix

| Boundary | Latest behavior | Evidence |
| --- | --- | --- |
| Typed builder | createComposition() writes V2; createCompositionV1() is explicit compatibility. | packages/coenx-video/test/latest-authoring-api.test.ts |
| CML | compileCmlProject() returns V2 for V2, V1 and unversioned CML; strict compileCmlProjectV2() and legacy compileCmlProjectV1() remain. Invalid/future versions reject. | latest-authoring-api.test.ts, authoring-cml-v2.test.ts |
| CLI JSON/CML | JSON parses as untrusted serialized input and normalizes; CML calls latest compiler. Render uses the guarded legacy projection only at renderer boundary. | packages/coenx-video/src/cli.ts, migration/runtime projection tests |
| Interactive browser fetch | Composition JSON normalizes before mounting current player; unsupported V2 runtime features fail closed. | src/runtime/browser-entry.ts, test/interactive-browser.test.ts Canvas/SVG browser smokes |
| .coenx4 browser reader | Manifest version validated independently; embedded composition returns canonical V2. | test/container-browser.test.ts |
| .coenx4 pack/unpack | V1 input is normalized before writing; native V2 round-trips as V2; manifest remains version 4; private verification/source metadata is filtered; unsupported current-runtime features reject. | test/container.test.ts |
| Interactive project compiler | Accepts serialized V1/V2, normalizes and validates V2, checks current-player compatibility and writes V2 composition.json. | test/interactive-compiler-v2.test.ts, test/interactive-browser.test.ts |
| DB Coenx tool | JSON and CML normalize to latest model before tool execution; focused tool integration tests pass. | packages/db/test/tool-coenx-video.test.ts |
| Server Coenx tool | V2 validation; .coenx4 receives canonical V2; MP4 renderer receives guarded V1 projection. | packages/server/src/tool/coenx-video.ts; server package typecheck |
| Preview / renderer / physics | Current runtime is still V1. Projection validates supported subset and rejects unsupported V2-only features. | test/runtime-projection-v2.test.ts, existing renderer/browser parity tests |

## 5. Verification

Final command/results recorded for this tree:

| Check | Result |
| --- | --- |
| Coenx full serialized suite | 232 passed, 0 failed, 806 assertions, 38 files; run with bun test --parallel=1 --max-concurrency=2 --reporter=dots under a 1.5 GiB systemd memory cap. |
| Coenx package typecheck | bun run typecheck → tsgo --noEmit: PASS, exit 0. |
| Server package typecheck | bun run typecheck → tsgo --noEmit: PASS, exit 0 on 2.9 GiB bounded-memory retry. |
| DB Coenx focused tool tests | 19 passed, 0 failed, 41 assertions (test/tool-coenx-video.test.ts). |
| Oxlint | 0 errors; one pre-existing warning for unused MOLECULES in scripts/bench-live-physics.ts. |
| Prettier | prettier --check over every changed/new TypeScript file: PASS. |
| Git whitespace check | git diff --check: PASS. |
| DB package-wide typecheck | Not accepted as PASS: tsgo --noEmit reaches transitive Coenx browser runtime source and reports missing DOM globals (CanvasRenderingContext2D, document, HTMLElement, etc.) under the DB package TypeScript lib configuration. The focused DB Coenx tool tests pass. |

Relevant test files:
- test/composition-migration-v2.test.ts
- test/runtime-projection-v2.test.ts
- test/constraint-order-v2.test.ts
- test/authoring-cml-v2.test.ts
- test/latest-authoring-api.test.ts
- test/interactive-compiler-v2.test.ts
- test/interactive-browser.test.ts
- test/container.test.ts
- test/container-browser.test.ts
- packages/db/test/tool-coenx-video.test.ts

## 6. Explicit limitations

- No native V2 solver or renderer is implemented in Phase 3. Rendering/physics compatibility is demonstrated through a fail-closed projection into the current V1 runtime, including semantic fixture equality and browser Canvas/SVG flows.
- V2 group/prefab/constraint/physics-only constructs that the current player cannot execute are rejected at the runtime boundary.
- The DB package-wide typecheck is blocked by DOM type globals in the transitive Coenx browser source graph under its current tsconfig; it is not represented as a passing check.
- No production deployment, service restart or data migration was performed by this task.

Phase 3 closes the schema, authoring, normalization, migration and latest-write contract only. Renderer/physics engine work remains in later approved phases.
