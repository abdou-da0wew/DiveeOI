# Phase 2.1 — Deterministic physics fixture corpus v1

**Date:** 2026-12-13 (Africa/Cairo)  
**Task:** COX-2.1  
**Status:** PASS  
**Repository:** `packages/coenx-video`

## Purpose

Create one engine-independent input corpus before comparing physics engines. Every candidate must receive the same body insertion order, transforms, shape dimensions, masses, gravity, fixed timestep, constraints and input events. Candidate-specific adapters may convert units and geometry, but may not silently drop unsupported features.

## Fixture contract

- Schema version: `1`.
- Coordinate convention: stage pixels, x-right/y-down.
- Scale: `100 pixels = 1 meter`.
- Fixed timestep: `1/60 s`.
- IDs are stable and unique; body insertion order is part of the fixture contract.
- Bodies use explicit shape, position, velocity, size, mass, static state, restitution and friction.
- Joint topology is engine-neutral: distance and revolute fixtures include body references, local anchors and relevant limits/stiffness.
- Input logs use zero-based next-tick indices and explicit impulse vectors.
- Snapshot checkpoints represent state after the named number of completed integration steps. Every replay fixture includes checkpoints at both step 0 and the final step.
- Randomized-looking distributions use an embedded deterministic PRNG and fixed numeric seeds; no wall-clock values or ambient `Math.random()` enter fixture generation.

## Corpus

| Fixture | Category | Bodies | Joints | Steps | Coverage |
|---|---:|---:|---:|---:|---|
| `body-count-016` | body-count | 16 | 0 | 120 | small baseline |
| `body-count-064` | body-count | 64 | 0 | 120 | medium baseline |
| `body-count-256` | body-count | 256 | 0 | 120 | large baseline |
| `body-count-512` | body-count | 512 | 0 | 120 | stress baseline |
| `collision-dense-128` | collision-density | 128 | 0 | 180 | overlapping mixed circles/boxes |
| `joints-distance-chain-16` | joints | 17 | 16 | 240 | anchored distance chain |
| `joints-revolute-chain-08` | joints | 9 | 8 | 240 | hinge chain with angular limits |
| `snapshot-replay-mixed-012` | snapshot-replay | 12 | 0 | 240 | seeded input log, five checkpoints |

Generated source JSON and content hashes are in `packages/coenx-video/test/fixtures/physics/v1/manifest.json`. Fixture generator: `packages/coenx-video/benchmarks/physics/generate-fixtures.ts`.

## Validation

Executed from `packages/coenx-video`:

```sh
bun benchmarks/physics/generate-fixtures.ts --check
bun test test/physics
bun run typecheck
bunx --bun prettier --check benchmarks/physics test/physics
```

Results:
- generated fixture corpus: 8/8 byte-for-byte current;
- test suite: 7 pass, 0 fail, 38 assertions;
- package typecheck: pass;
- Prettier: all fixture/runner source formatted.

The tests validate schema and cross-reference integrity, deterministic regeneration and per-fixture SHA-256 values, body-count coverage, dense shape diversity, distance/revolute joint topology, ordered input logs, snapshot range/order, and deterministic replay checkpoint hashes.

## Current solver capability boundary

The current custom `LivePhysicsWorld` is a TypeScript 2D solver. Its collision loop checks body pairs and therefore scales as O(n²). The fixture adapter can run body-count, collision-density and snapshot/replay cases. It explicitly rejects both joint fixtures: the current solver has no joint model. It also captures repeatable checkpoint hashes, but does not provide a serialized world snapshot/restore API. Those are known gaps, not silently approximated features.

## Candidate research notes (not an engine selection)

- Rapier JavaScript 0.21.0 offers separate normal, SIMD, and deterministic WASM builds; deterministic compatibility packages embed WASM in the JS distribution to improve bundler compatibility. Deterministic builds are documented as cross-platform deterministic when initialization and insertion order are identical. The 2D and 3D deterministic compatibility packages are pinned for the benchmark spike at 0.21.0. References: `https://www.rapier.rs/docs/user_guides/javascript/determinism/`, `https://www.rapier.rs/docs/user_guides/templates/getting_started_js/`.
- Rapier is Apache-2.0. Reference: `https://rapier.rs/docs/`.
- Box2D v3.1's official release notes list cross-platform determinism improvements and the 3.1 feature set. Box2D 3.2.0 was published on 2026-10-18 and changes joint-definition APIs; it is not the target of this comparison. The browser/WASM wrapper is pinned to `box2d3-wasm@5.2.0`, published before the 3.2 release, as the 3.1-era candidate. Wrapper version and bundled API are explicitly recorded; the wrapper's upstream submodule revision must be verified against the Box2D 3.1 tag before any selection decision. References: `https://box2d.org/documentation/md_release__notes__v310.html`, `https://box2d.org/posts/2026/10/box2d-3.2/`, `https://www.npmjs.com/package/box2d3-wasm?activeTab=versions`.
- Box2D core is MIT-licensed; the wrapper package metadata is MIT. Box2D 3.1 determinism guidance assumes consistent precision. References: `https://box2d.org/documentation/md_questions.html`, `https://www.npmjs.com/package/box2d3-wasm`.

No candidate has been selected. The benchmark package is isolated under `packages/coenx-video/benchmarks/physics/` and does not add engine dependencies to the runtime package. Benchmarking, per-step percentile reporting, browser/MP4 parity, and wrapper-submodule revision verification remain COX-2.2–2.5 work.
