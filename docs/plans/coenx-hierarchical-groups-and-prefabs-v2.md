# Coenx v2 hierarchical groups and reusable prefabs

**Phase task:** COX-3.2
**Status:** COX-3.2 model/resolver deliverable DONE (2026-12-15); Canvas/MP4/runtime integration remains open in Phases 4/5.
**Version:** Composition schema v2; does not change the `.coenx4` container envelope.

## 1. Scene graph contract

The v2 scene graph is a recursive ordered tree. A scene's `nodes` array contains root nodes, and each root is one of:

- `VisualNode`: an existing typed visual primitive. Its geometry/properties retain the current node meaning, but its coordinates are local to its parent content space.
- `GroupNodeV2`: a transform/compositing container with an ordered `children` array. Groups may nest.
- `PrefabInstanceNodeV2`: an instance of a top-level reusable prefab definition. It behaves as a group in the resolved render tree and may itself be nested under groups or other prefab instances.

Every graph node ID is unique among its siblings, rather than globally across all descendants. IDs remain stable authored names. The stable address of a descendant is the scene ID plus its path from the scene root. A top-level node path is `["shape"]`; a nested node path may be `["toolbar", "icon-group", "search-icon"]`. `nodeAddressKey()` serializes a path as slash-separated segments. `/` is forbidden by the existing node ID grammar, so path tokens remain unambiguous. The `sceneId` remains a separate part of `NodeAddressV2`.

This enables prefab-local IDs to be reused in multiple instances: `first-card/content/title` and `second-card/content/title` are different stable runtime addresses without inventing random IDs or rewriting the authored prefab definition.

## 2. Group coordinate and composition semantics

A `GroupNodeV2.transform` is a local-to-parent transform at the group's local origin:

- `x`, `y`: translation in parent content coordinates;
- `rotation`: degrees clockwise in the Coenx stage coordinate system, matching visual-node rotation;
- `scaleX`, `scaleY`: local axis scales, defaulting to 1.

A visual node inside a group uses its existing `x`, `y`, width and height fields in that group's local coordinates. Nested group transforms compose parent-to-child as affine matrices. The renderer must preserve the full composed matrix; it must not repeatedly decompose and round nested rotation/non-uniform-scale combinations back to a lossy rotation/scale tuple.

Group properties are applied to the composed child layer, not copied independently to each child:

- `visible: false` suppresses the complete subtree;
- `opacity` composites the group once, after drawing its children, avoiding the incorrect over-bright result from multiplying opacity separately on overlapping children;
- `clipPathId` and `maskId` scope to the complete subtree and combine with child-local clip/mask operations;
- `effects` apply to the isolated group composite in declared order;
- `zIndex` orders the group among its siblings. Children keep their own relative order within that group. Sorting uses stable sibling order as the tie-breaker.

The resolved graph deliberately preserves group nodes, rather than flattening them to adjusted visual nodes. This is required for correct group opacity/effects and nested clip/mask semantics. Canvas/SVG/native drawing, hit testing, animation and physics must consume the same resolved hierarchy or an equivalent matrix/layer representation.

## 3. Prefab definition and parameters

A composition v2 has a top-level `prefabs` array. Each `PrefabDefinitionV2` contains:

- stable prefab `id`;
- `schemaVersion: 1`, independent of the composition schema version;
- reusable root `nodes`, which may include visual nodes, groups and nested prefab instances;
- typed parameters (`string`, finite `number`, `boolean`) with explicit defaults;
- parameter bindings that map a parameter to a visual-node path and a property supported by that node kind.

A `PrefabInstanceNodeV2` references one `prefabId` and supplies a `parameters` object. Missing values use the declared defaults; unknown parameter names and wrong value types are rejected. The instance wrapper also supports group transform, opacity, visibility, z-order, clipping, masking and effects.

The first parameter-binding surface is intentionally small and typed. It covers common transform/geometry values, opacity/visibility, text/color/fill/stroke, radius, placeholder and button disabled state. A binding must target an existing visual node path within its prefab definition, and that node kind must support the property. A parameter cannot bind to a group, prefab-instance wrapper or a property that would require arbitrary code evaluation. Parameters are declarative data only.

Bindings target visual descendants in the prefab definition through groups. They do not reach through a nested prefab instance into another prefab's internal tree. A nested prefab exposes only its own declared parameters. This preserves encapsulation and avoids implicit cross-prefab mutation.

Nested prefab definitions are permitted, but the definition graph must be acyclic. A prefab may not reference itself, directly or indirectly. Instantiation uses the stable instance path as the prefix for every internal node address. Two instances share the same authored definition but get distinct addresses and independent parameter values.

## 4. Resolution and deterministic limits

`resolveSceneGraphV2(scene, prefabs)` expands prefab instances into renderer-neutral `ResolvedGroupV2` / `ResolvedVisualV2` nodes. It:

1. validates sibling IDs, group nesting, prefab references, prefab cycles, parameter schemas, binding targets and value types;
2. copies prefab template nodes before applying instance bindings, never mutating the source definition;
3. recursively expands nested prefab instances in stable source order;
4. retains group wrappers and transforms for the renderer;
5. assigns each resolved node a stable `NodeAddressV2` and slash-path ID key.

The first implementation enforces these bounds:

- maximum group tree depth: 32;
- maximum prefab definition dependency depth: 16;
- maximum prefab definitions per composition: 512;
- maximum sibling nodes: 5,000;
- maximum declared graph nodes across the validated composition: 50,000;
- maximum nodes after prefab expansion in one scene: 20,000.

The expansion is deterministic for a fixed composition and prefab set. It does not generate IDs, read files, load assets or execute scripts. The current implementation exposes the recursive model and resolver; it does not yet plug the resolved tree into Canvas/SVG/native drawing, event dispatch, physics mapping or MP4 rendering. Those integration gates belong to the later runtime/physics tasks and must not be claimed as complete here.

## 5. Validation invariants

- Node IDs are valid stable identifiers and unique among siblings at every nesting level.
- Prefab IDs and parameter IDs are valid and unique in their own scopes.
- Every instance references an existing prefab.
- Every parameter binding references a declared parameter and a supported property on an existing visual target.
- Every instance parameter is declared and has the declared primitive type; omitted values use defaults.
- Prefab dependency graph is acyclic and within the depth bound.
- Group transforms are finite; opacity is in `[0, 1]`; visibility is boolean; z-index is finite.
- Group children remain ordered; z-order sorting is stable within each parent stacking context.
- Resolved runtime IDs are path-scoped. No prefab template IDs are rewritten in the source definition.

This structural validator is intentionally separate from the full composition semantic validator. V2 composition validation must additionally validate scene/resource references, asset/font references, audio, interaction targets, timeline actions, physics body addresses, 3D data and render-profile limits. Those checks must use resolved `NodeAddressV2` paths rather than assuming all node IDs are root-level globally unique strings.

## 6. v1 compatibility mapping

The baseline v1-to-v2 migration is lossless for flat scenes:

- every v1 scene root visual node remains a root `SceneGraphNodeV2` visual node;
- its node ID, geometry, transform, order and all properties are unchanged;
- `prefabs` is initialized to an empty array;
- no synthetic group is created, and no node ID is rewritten;
- existing scene interactions, timeline actions and physics body references continue to target the same root node IDs.

Only newly authored v2 documents use nested groups and prefab instances. Migration of v1 data does not guess a hierarchy or infer reusable prefabs from visual similarity. The general normalization/validation boundary is defined in `docs/plans/coenx-composition-v2-schema-and-migration-contract.md`.

## 7. Implementation status and next gates

Implemented in this COX-3.2 increment:

- `types-v2.ts`: versioned composition/scene graph, group, prefab, parameter and address types;
- `scene-graph-v2-validation.ts`: structural limits, sibling identity, prefab definitions, dependency-cycle detection, typed parameter/binding validation;
- `scene-graph-v2.ts`: deterministic prefab expansion into an addressed tree without mutating prefab definitions;
- focused tests for nested groups, two independent prefab instances, parameter overrides, stable addresses, cycles, missing definitions, invalid bindings, duplicate IDs, resource scopes, malformed resource input, group effects and detached resolver output. Verification: 8 tests / 40 assertions; full package 191 tests / 696 assertions; typecheck and lint pass.

Still required before the full scene graph feature is considered complete:

- wire `VideoCompositionV2` into the canonical composition validator after COX-3.3 settles constraints/verification data;
- support address-based interaction/timeline/physics references in the full v2 semantic validator;
- make Canvas/SVG/native renderers, hit testing, animation and controls consume the same resolved hierarchy and group compositing semantics;
- verify prefab/group output in MP4 baking, `.coenx4` playback and browser input tests;
- align CML and typed builder output in COX-3.4;
- implement and verify v1 fixture migration in COX-3.5.

COX-3.2 is complete as a schema/model/validation/resolution deliverable. This is intentionally not a claim of end-user runtime support: renderer, interaction, MP4 and physics consumers belong to the separately tracked Phase 4/5 acceptance gates. Keep those tasks open until their own browser/package evidence passes.
