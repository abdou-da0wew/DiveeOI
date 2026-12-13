# Coenx schema and runtime ABI evolution contract

**Document ID:** COX-SCHEMA-001  
**Contract version:** 1.0.0  
**Tracker item:** COX-1.5  
**Status:** Engineering specification  
**Reviewed:** 2026-12-13

## 1. Purpose

Define the compatibility and migration rules for every persisted or exchanged Coenx contract. The objective is to prevent changes in the scene graph, authoring AST, runtime bridge, renderer protocol, physics state, event payloads, and .coenx4 package envelope from silently breaking existing projects.

This is a design contract. It does not claim that every migration, schema registry, ABI adapter, or package validator described below has been implemented.

## 2. Independent version axes

Coenx has independent version axes. A change to one axis must not implicitly rewrite or increment the others.

| Axis | Identifier | Current baseline | Controls |
|---|---|---:|---|
| Composition schema | compositionVersion | 1 | Serialized VideoComposition shape and semantics |
| CML source grammar | cmlVersion | 1 | Declarative markup and style subset |
| Script language | language + languageVersion | coenx-ts / 1 | Restricted behavior source syntax and semantics |
| Typed AST | astVersion | 1 | Compiler-owned syntax/semantic node contract |
| Runtime ABI | runtimeAbiVersion | 1 (confirm actual package metadata before implementation) | Host/player/compiled composition interaction protocol |
| Event schema | eventSchemaVersion | 1 | Typed input, collision, lifecycle and host bridge events |
| Physics schema | physicsSchemaVersion | 1 | Body, collider, material, constraint, query and snapshot shape |
| Package envelope | packageFormatVersion | .coenx4 v4 family | Container directory/manifest/asset encoding |
| Capability registry | capabilitySchemaVersion | 1 | Capability identity and renderer-support vocabulary |

The authoritative numeric values must be read from the actual source/package before implementation. This document establishes the axes and compatibility rules, not a license to invent the deployed values.

A change to serialized field names, types, requiredness, units, coordinate convention, default semantics or event ordering is a contract change even when the TypeScript type still compiles.

## 3. Versioned document envelope

Every persisted composition has a small explicit header. The canonical target shape is:

~~~ts
interface CoenxDocumentHeaderV1 {
  format: "diveeoi.coenx-document"
  packageFormatVersion: number
  compositionVersion: number
  source?: {
    cmlVersion?: number
    language?: "coenx-ts"
    languageVersion?: number
    astVersion?: number
    sourceSha256?: string
  }
  requiredRuntimeAbi: number
  capabilitySchemaVersion: number
  physicsSchemaVersion: number
}
~~~

The .coenx4 container also has its own manifest and package-format version. The composition document header and package envelope are separate, because a container can change compression, signatures, or asset layout without changing scene semantics.

A parser must reject:
- missing required version identity;
- unknown future major versions;
- duplicate or contradictory version declarations;
- unsupported required runtime ABI;
- malformed schema envelopes;
- unsupported capability/schema versions that affect required behavior.

A parser may accept an older version only when a registered migration adapter is available and the source version is explicitly known.

## 4. Change classification

Every contract change must be classified before implementation.

| Class | Examples | Required action |
|---|---|---|
| Additive optional | New optional node field with a safe legacy default | Minor schema revision; old documents remain valid |
| Additive capability | New renderer advertises a new optional capability | Capability registry update and conformance tests |
| Restrictive validation | An unsafe malformed value previously accepted is now rejected | Document compatibility impact; preserve a migration diagnostic |
| Semantic change | Existing field changes units/default/order/meaning | New major schema or explicit migration |
| Breaking removal/rename | Remove a node/action/event or rename a required field | New major schema and migration adapter |
| Runtime ABI break | Bridge message or lifecycle handshake changes incompatibly | New runtime ABI version and adapter boundary |
| Container-only change | Change compression, index layout or optional asset packing | Package format revision; composition schema unchanged |

Do not use an optional field addition to hide a semantic change. Units, axis direction, default values, frame timing, event ordering and renderer semantics are behavior, not mere metadata.

## 5. Migration model

Migrations are explicit, deterministic, version-to-version transformations.

A migration adapter declares:
- source and target versions;
- accepted input schema;
- output schema;
- deterministic transform;
- diagnostics and loss report;
- whether the transform is lossless;
- fixtures proving the exact before/after semantics.

Migration rules:
1. Migrations are pure functions over an immutable input snapshot.
2. A migration never reads local files, network state, current time, random values, user preferences or environment variables.
3. Each migration produces a new document. The source is not modified in place.
4. Migrations never discard unknown fields silently. Unknown data is either preserved in a namespaced extension bag when explicitly permitted, or rejected with a diagnostic.
5. Lossy migrations require explicit user/agent approval and a report of fields/features that cannot be represented.
6. Migrations are one-way by default. No automatic downgrade is implied.
7. Migration chains are explicit and ordered, such as composition v1 -> v2 -> v3. The loader must not guess a chain.
8. The migration report includes source/target versions and SHA-256 of the source and result.
9. An unrecognized future version is rejected, never interpreted as the latest known version.
10. A migration cannot claim semantic preservation when a feature is unsupported on the target renderer. Required features must be retained or the migration fails.

## 6. Compatibility matrix

| Producer | Consumer | Policy |
|---|---|---|
| Older supported composition | Newer runtime | Load through the exact registered migration/compatibility adapter |
| Newer composition | Older runtime | Reject if required ABI or capability version exceeds support |
| Newer optional field | Older runtime | Preserve only if extension handling is explicitly defined; otherwise reject |
| Older event schema | Newer runtime | Normalize through an event adapter before dispatch |
| Newer event schema | Older runtime | Reject event stream or select an explicitly versioned compatibility encoder |
| Older package envelope | Newer loader | Decode through a package adapter, then validate the contained composition |
| Newer package envelope | Older loader | Reject with a supported-version diagnostic |
| Newer source language | Older compiler | Reject; never reinterpret as v1 |
| Older source language | Newer compiler | Compile through an explicitly selected parser/type-checker adapter |

Runtime ABI compatibility is a separate check from successful JSON decoding. A structurally valid document can still be impossible to execute.

## 7. Runtime ABI contract

The runtime ABI defines the host/player boundary, including:
- initialization handshake and ABI negotiation;
- composition loading and validation result;
- scene/frame evaluation;
- typed input dispatch;
- deterministic event ordering;
- audio cue scheduling;
- state snapshot and restore;
- seek/pause/resume/destroy lifecycle;
- accessibility and overlay hit-testing contract;
- output metadata, verifier status and capability diagnostics.

Every ABI message has a stable discriminant, schema version, payload schema and deterministic ordering rule. Unknown message types must be rejected or ignored only when explicitly marked optional. Required unknown messages fail closed.

The host/player must not infer semantics from a field name alone. A field rename, coordinate-unit change, event ordering change or new lifecycle state needs a versioned adapter.

## 8. Physics snapshot evolution

Physics world snapshots are versioned independently from composition documents. They include engine identity/version, fixed-step frequency, unit scale, deterministic seed/state, body/collider IDs, material coefficients, constraints, contact state, and any engine-specific state required to resume deterministically.

A snapshot from a different engine build is not assumed compatible. The runtime must either:
- restore it through a tested migration adapter;
- replay from a versioned deterministic input log;
- or reject restoration and request a clean simulation.

Never restore engine-private bytes across engine versions without an explicit compatibility guarantee from the engine and a Coenx test.

## 9. Package migration and private metadata

Public .coenx4 package metadata contains only what the loader needs to validate and play the composition: package/ABI versions, scene/composition identifiers, asset hashes and MIME types, declared capabilities, and explicitly public provenance.

Private provenance, user workspace paths, original filesystem locations, prompts, agent profile data, internal skill content, raw tool outputs, access tokens, private verification traces and storage implementation details remain outside the public package. A package migration must not accidentally promote private metadata into its public manifest.

## 10. Validation and diagnostics

A version validator returns a structured result:
- supported/unsupported status;
- document and required-runtime versions;
- migration path selected, if any;
- lossless/lossy classification;
- missing capabilities;
- stable diagnostic codes and source locations;
- source and migrated document hashes.

Errors must distinguish malformed schema, unsupported version, missing adapter, ABI mismatch, capability mismatch, lossy migration needing approval, and corrupted package bytes.

## 11. Required conformance fixtures

Each schema and ABI release includes:
- a valid minimal fixture for every supported version;
- a full feature fixture for every node/action/trigger family;
- unknown major/minor version fixtures;
- missing and contradictory version fixtures;
- unknown-field preservation/rejection fixtures;
- explicit migration fixtures for every supported edge;
- semantic equivalence assertions for lossless migrations;
- rejection tests for lossy or unsupported features;
- package envelope and asset hash fixtures;
- ABI handshake and event ordering fixtures;
- snapshot restore/replay fixtures across supported runtime builds.

The CI drift check must fail when a schema changes without a version decision, migration policy, fixture update and generated documentation update.

## 12. Current implementation boundary

The current repository has versioned composition and package/container concepts, but this document does not assert that all source, composition, physics, event and runtime ABI axes are currently serialized or migrated. Before implementing adapters, inspect the actual schema definitions, package metadata and player bridge. Record the exact current values in the migration registry, then implement the first real migration from that verified baseline.

**COX-1.5 completion boundary:** versioning and migration contract specified. Migration implementation and conformance fixtures remain follow-on work where the tracker assigns them.
