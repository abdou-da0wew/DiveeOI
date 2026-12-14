# Phase 2 — Physics engine benchmark comparison

**Recorded:** 2026-12-14 (Africa/Cairo)  
**Tasks:** COX-2.2 and COX-2.3  
**Status:** Benchmark matrix complete; production engine selection remains open.  
**Fixture contract:** `docs/plans/evidence/coenx-phase2-physics-fixtures-2026-12-13.md`  
**Raw aggregate:** `packages/coenx-video/benchmarks/physics/results/physics-matrix-rotated-2026-12-14T00-07-50.542Z.json`

## Executive findings

The custom TypeScript solver is adequate for small scenes, but its pairwise collision pass becomes the dominant scaling limit: the 512-body fixture took a median 214.41 ms, versus 24.50 ms for the Box2D 3.1 candidate and 48.93 ms for Rapier 2D.

The pinned Box2D 3.1 WASM candidate led this particular 2D fixture corpus in median full-fixture time for all body-count sizes, the dense-collision scene, both joint scenes, and snapshot/replay. It also had the smallest measured runtime package and JS/WASM asset footprint. Rapier 2D remains a strong alternative: it is considerably faster than the current solver at scale, provides native world snapshots that round-trip to exact checkpoint hashes, and has a documented cross-platform deterministic JavaScript/WASM build. The Box2D 3.1 core also has native snapshots, but the pinned `box2d3-wasm@4.2.0` wrapper does not expose those functions.

**No canonical engine is selected by this evidence.** COX-2.4 browser/packaged-browser/MP4 parity and COX-2.5 dependency, licensing, determinism, wrapper maintenance and upgrade review remain open. COX-2.6 must account for the Box2D snapshot binding gap and the wrapper's age before selecting a production adapter.

## Test environment and method

- CPU: Intel Core i5-10210U @ 1.60 GHz; 8 logical cores.
- Memory: 7,512,547,328 bytes reported by the host.
- OS/runtime: Linux x64, Bun 1.4.5.
- Fixtures: the eight checked-in v1 engine-independent scenarios.
- Fixed step: 1/60 s; stage-to-world scale: 100 px/m; stable body and joint insertion order.
- Runs: four isolated candidate-process rounds with candidate order rotated each round; three measured full-fixture repetitions after one warmup in each process. This yields 12 measured full-fixture runs per candidate/fixture and puts each candidate in every process-order position once.
- Each candidate is imported and run in its own sequential Bun process. A process exits before the next candidate begins, so its WASM module is not co-resident with the other engine modules.
- Module import, WASM initialization, world/body/joint setup, simulation elapsed time, per-step p50/p95/p99, checkpoint capture time and snapshot restore time are recorded separately.
- State extraction happens only at declared fixture checkpoints. Per-step latency timers bracket the engine `step` call, not host-side state extraction.
- Process RSS/heap/external deltas and maximum-RSS high-water growth are recorded as indicative host memory-pressure measurements. They are not an allocator-level measurement of exact live engine-owned memory.
- Package footprint is installed package directory size. Runtime asset footprint is the explicit JS glue plus WASM binary bytes. These are uncompressed figures, not compressed browser-transfer predictions.

The matrix order rotation was added after a fixed-order run showed a large slowdown when Rapier 3D was always measured last. The accepted result is the rotated, process-isolated report above; earlier fixed-order/combined-process reports are diagnostic only.

## Engine identity, version and asset footprint

| Candidate | Exact candidate pin | Module import median | WASM init median | Installed package | Explicit runtime JS/WASM assets | License in package metadata |
|---|---|---:|---:|---:|---:|---|
| Current custom solver | Workspace source | 1.3 ms | 0 ms | 0.02 MB | 0.01 MB | Project |
| Rapier 2D | `@dimforge/rapier2d-deterministic-compat@0.21.0` | 14.8 ms | 38.8 ms | 12.22 MB | 6.19 MB | Apache-2.0 |
| Box2D 3.1 | `box2d3-wasm@4.2.0` | 1.1 ms | 100.3 ms | 1.29 MB | 0.56 MB | MIT |
| Rapier 3D | `@dimforge/rapier3d-deterministic-compat@0.21.0` | 17.1 ms | 51.2 ms | 15.13 MB | 7.82 MB | Apache-2.0 |

The Box2D wrapper pin was verified from source rather than inferred from its package age: wrapper tag `v4.2.0` is commit `e41bdb94f6dd87fabf44543a190f78b1e593066c`; its Box2D submodule is commit `0f2b0246f39594e93fcc8dde0fe0bb1b20b403f9`; that submodule's `CMakeLists.txt` declares `VERSION 3.1.0`. Later `box2d3-wasm` 5.x tags inspected during this work pin Box2D 3.2.0 and are not used in the approved 3.1 comparison.

The current npm package listing shows `box2d3-wasm` has moved on to 6.0.0; the chosen 4.2.0 wrapper was selected specifically because its source submodule pins Box2D 3.1.0. This creates a compatibility and maintenance review item: the package's current version is not the Box2D 3.1 candidate, and the 4.2.0 wrapper's age/API binding coverage must be reviewed before production use.

## Median full-fixture elapsed time

Milliseconds; lower is faster. Each cell is the median of the 12 measured full-fixture runs across the four isolated process rounds.

| Fixture | Current custom | Rapier 2D | Box2D 3.1 | Rapier 3D |
|---|---:|---:|---:|---:|
| 16 bodies | 1.34 | 5.75 | **4.42** | 5.80 |
| 64 bodies | 4.08 | 7.73 | **6.10** | 9.95 |
| 256 bodies | 53.93 | 19.04 | **14.70** | 22.24 |
| 512 bodies | 214.41 | 48.93 | **24.50** | 65.79 |
| Dense 128-body collision scene | 99.14 | 56.95 | **29.99** | 99.40 |
| 16 distance joints | Unsupported | 10.54 | **4.73** | 16.09 |
| 8 revolute joints | Unsupported | 12.27 | **3.31** | 30.14 |
| 12-body snapshot/replay | 1.43 | 7.55 | **4.05** | 10.42 |

The current solver wins the smallest scene and small replay fixture because it avoids WASM startup/runtime and has very little setup cost. That advantage disappears rapidly as the body count and collision density rise. Its 512-body median is roughly 8.9 times the Box2D 3.1 median on this host.

## Per-step tail latency

p95 microseconds across the per-step samples from the 12 full-fixture runs. This measures the physics step call itself; it excludes checkpoint serialization.

| Fixture | Current custom | Rapier 2D | Box2D 3.1 | Rapier 3D |
|---|---:|---:|---:|---:|
| 16 bodies | 15.9 | 80.4 | **28.1** | 78.0 |
| 64 bodies | 48.5 | 103.6 | **27.7** | 152.7 |
| 256 bodies | 594.6 | 294.7 | **41.2** | 341.7 |
| 512 bodies | 3,398.5 | 850.2 | **69.7** | 1,318.8 |
| Dense 128-body collision scene | 889.4 | 823.7 | **274.6** | 1,801.9 |
| 16 distance joints | Unsupported | 62.7 | **24.8** | 92.1 |
| 8 revolute joints | Unsupported | 75.3 | **18.4** | 164.4 |
| 12-body snapshot/replay | 7.6 | 45.9 | **21.5** | 67.4 |

The unusually high Rapier 2D p95 for the 16-body fixture is a tail outlier; its median step call is 22.9 µs. The full raw distribution is preserved in the JSON report. Do not base selection on one p95 column without considering distributions and browser measurements.

## Snapshot, checkpoint and restore behavior

- **Rapier 2D:** native `world.takeSnapshot()` snapshots were produced at each named checkpoint. The adapter restored the initial checkpoint into a fresh world, reconstructed each fixture body by stable handle, and compared the restored complete body-state hash to the original checkpoint hash. All fixture tests across all process rounds matched. Snapshot restore medians ranged from approximately 164 µs on the revolute fixture to 2.22 ms on the 512-body fixture.
- **Rapier 3D:** the same native snapshot/fresh-world restore/hash check passed for every fixture and process round. Restore medians were approximately 193 µs to 2.69 ms depending on state size.
- **Box2D 3.1 core:** the upstream core exposes `b2World_GetSnapshot`, `b2World_RestoreFromSnapshot` and `b2CreateWorldFromSnapshot`. However, those C APIs are not present in the pinned `box2d3-wasm@4.2.0` TypeScript declaration/binding surface. This adapter therefore measures JSON body-state checkpoint capture only, explicitly reports native restore as unavailable and does not claim snapshot parity. The Box2D JSON checkpoint bytes are smaller because they encode only the selected body state and must not be compared as if they were equivalent to Rapier's native full-world snapshot.
- **Current custom solver:** supports repeatable JSON body-state checkpoint capture but has no native world serialization/restore implementation. Joint fixtures are rejected, not silently stripped.

## Determinism and capability observations

All four candidates produced identical final and named checkpoint hashes across the repeated same-host runs for their supported fixture sets. This is a local repeated-run result, not a cross-platform verification. Rapier's JavaScript/WASM documentation describes cross-platform determinism when simulations begin with the same parameters and construct bodies/colliders/joints in the same order. It also warns that non-deterministic transcendental initialization such as `Math.sin`/`Math.cos` can invalidate the initial conditions. Box2D 3.1 documentation describes cross-platform determinism as a 3.1 improvement, subject to consistent precision. Neither statement substitutes for our required browser/packaged-browser tests.

| Capability | Current custom | Rapier 2D | Box2D 3.1 wrapper 4.2.0 | Rapier 3D |
|---|---|---|---|---|
| Circles and boxes | Yes | Yes | Yes | Yes (2D embedded in XY plane) |
| Distance / revolute joints | No / No | Yes / Yes (distance mapped to spring approximation) | Yes / Yes (native Box2D 3.1 definitions) | Yes / Yes (distance mapped to spring approximation) |
| Cross-platform deterministic build documented | Not claimed | Yes, JavaScript/WASM | Yes for Box2D 3.1 core | Yes, JavaScript/WASM |
| Native snapshot/restore available through pinned candidate binding | No | Yes | No (core API not bound by wrapper) | Yes |

The Rapier distance constraint adapter converts fixture frequency/damping ratio into spring stiffness and damping using the two bodies' reduced mass. This is a documented approximation: angular anchor inertia is not included. The Box2D adapter uses the 3.1 distance-joint definition with frequency/damping ratio. The two joint solvers are consequently not perfectly identical constraint formulations; this must be considered in a deeper joint-quality evaluation.

Rapier 3D embeds the same 2D fixtures in the XY plane, with fixed depth and zero z gravity/velocity. It is included as an architectural comparison candidate, not a fair 2D replacement for the 2D engines. Its added 3D memory/runtime costs are visible in the measurements.

## Memory observations and caveats

The process-isolated matrix records RSS, heap, external/ArrayBuffer deltas and a process maximum-RSS high-water increase around each fixture. High-water growth maxima observed during this run were approximately:

- Current custom: 13.6 MB.
- Rapier 2D: 61.4 MB, with the largest increase on the 512-body case.
- Box2D 3.1 wrapper: 19.1 MB.
- Rapier 3D: 60.9 MB, with the largest increase on the 512-body case.

These are process high-water observations, not precise per-engine live allocations; the OS allocator may retain memory, Bun GC affects heap samples, and `maxRSS` is a process lifetime high-water mark. Use them as a memory-pressure warning, not as an exact heap comparison. The full per-fixture readings are in the raw JSON.

## Reproducibility

From `packages/coenx-video/benchmarks/physics`:

```sh
bun install --frozen-lockfile --dry-run
bun run fixtures:check
PHYSICS_REPETITIONS=3 bun run bench:matrix
```

The accepted matrix runner rotates candidate order over four rounds and uses one sequential Bun process per candidate per round. For a quicker diagnostic use fewer rounds/repetitions, but only the stored rotated matrix is used for the COX-2.2/2.3 completion evidence.

## Dependency and source references

- Box2D v3.1 release notes: <https://box2d.org/documentation/md_release__notes__v310.html> (lists cross-platform determinism among v3.1 improvements).
- Box2D determinism FAQ: <https://box2d.org/documentation/md_questions.html> (states cross-platform determinism is available as of v3.1; assumes precision is not mixed).
- Box2D snapshot API: <https://box2d.org/documentation/group__snapshot.html> (documents full-world snapshot, restore-in-place and create-from-snapshot functions; API is marked experimental).
- Box2D recording and replay: <https://box2d.org/documentation/recording.html>.
- Rapier JavaScript/WASM determinism: <https://www.rapier.rs/docs/user_guides/javascript/determinism/> (requires identical initial parameters and insertion order; cautions about transcendental initialization).
- `box2d3-wasm` version history: <https://www.npmjs.com/package/box2d3-wasm?activeTab=versions> (current npm line has advanced beyond 4.2.0, reinforcing the wrapper-maintenance review requirement).
- Wrapper source tag: <https://github.com/Birch-san/box2d3-wasm/tree/v4.2.0>.
- Box2D source pin: <https://github.com/erincatto/box2d/tree/0f2b0246f39594e93fcc8dde0fe0bb1b20b403f9>.

## Acceptance state

- **COX-2.2 — PASS:** all four candidates were benchmarked against the common corpus; unsupported joints were explicitly skipped for the current solver.
- **COX-2.3 — PASS:** cold module import/WASM initialization, installed package size, runtime JS/WASM bytes, per-step percentiles, memory-pressure observations and checkpoint capture/restore were measured and recorded.
- **COX-2.4 — OPEN:** browser, packaged-browser and MP4 bake parity remain untested.
- **COX-2.5 — OPEN:** dependency health, source maintenance, full license audit, determinism constraints and upgrade policy require a separate decision record. Box2D wrapper age and missing snapshot bindings are key findings.
- **COX-2.6 — OPEN:** no production engine is selected. Box2D 3.1 is the strongest measured 2D runtime candidate on this host, while Rapier 2D has the strongest currently-integrated native snapshot path. Browser parity and wrapper/API gaps must be resolved before selection.
