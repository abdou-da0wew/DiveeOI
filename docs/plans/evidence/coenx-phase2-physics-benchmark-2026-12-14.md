# Phase 2 — Physics engine benchmark comparison

**Recorded:** 2026-12-14 (Africa/Cairo)
**Tasks:** COX-2.2 and COX-2.3
**Status:** PASS — current five-candidate matrix complete
**Fixture contract:** `docs/plans/evidence/coenx-phase2-physics-fixtures-2026-12-13.md`
**Accepted raw aggregate:** `packages/coenx-video/benchmarks/physics/results/physics-matrix-rotated-2026-12-14T06-07-40.774Z.json`

## Executive findings

The current TypeScript solver is the lowest-overhead option for very small scenes, but it does not implement either joint type in the shared corpus and its pairwise collision pass degrades sharply as body counts rise. The external 2D candidates all improve the larger fixtures. Box2D 3.3.0 through `box2d3-wasm@7.0.1` is the selected benchmark winner: it has the lowest median among the external 2D candidates in all eight supported fixture categories, and it restores its native snapshots to exact named-checkpoint hashes in every process round.

Box2D 3.3.0 is not an unconditional win: its full-world snapshot format is explicitly experimental, and the browser/WASM wrapper is community-maintained rather than the upstream Box2D project's official JS binding. The snapshot policy and wrapper upgrade controls are captured in COX-2.5. Rapier 2D remains the designated fallback candidate because its official deterministic compatibility package and native snapshot workflow passed the same suite, but its measured runtime payload and median fixture times are higher on this host.

## Test environment and method

- Host: Intel Core i5-10210U @ 1.60 GHz, 8 logical cores, 7,512,547,328 bytes reported memory.
- OS/runtime: Linux x64, Bun 1.4.5.
- Corpus: eight checked-in engine-independent fixture scenarios, including 16/64/256/512 bodies, dense 128-body collisions, distance and revolute joint chains, and snapshot/replay.
- Fixed simulation step: 1/60 s; stage-to-world scale: 100 px/m; deterministic seed, stable body/joint insertion order and fixed input log.
- Matrix: five isolated candidate-process rounds with candidate order rotated each round; one warmup and three measured full-fixture repetitions in every process. This is 15 measured full-fixture runs per candidate/fixture.
- Candidates ran sequentially in separate Bun processes. Candidate WASM modules were not co-resident. Import, WASM initialization, setup, per-step p50/p95/p99, snapshot capture and restore were measured separately.
- Memory observations are process RSS/heap/external deltas and high-water changes, not allocator-exact engine-owned memory.
- Package footprint is installed package directory size. Runtime asset footprint is explicit JS glue plus WASM bytes, uncompressed.
- Unsupported cases are reported as skips, not silently stripped from a fixture. The current custom solver skips both joint fixtures because it has no joint model.

## Candidate identity and dependency footprint

| Candidate      | Exact package / source pin                                                                                                                | Core version | Import / WASM init median | Installed package | Runtime JS/WASM assets | License    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -----------: | ------------------------: | ----------------: | ---------------------: | ---------- |
| Current custom | Workspace source                                                                                                                          |          N/A |            1.26 / 0.01 ms |          24,751 B |                9,976 B | Project    |
| Rapier 2D      | `@dimforge/rapier2d-deterministic-compat@0.21.0`, source commit `b716d375efc0201003f0cd9ef7168eee0b62c177`                                |    Rapier 2D |          11.47 / 33.74 ms |      12,220,934 B |            6,191,471 B | Apache-2.0 |
| Box2D 3.1      | `box2d3-wasm@4.2.0`, wrapper commit `e41bdb94f6dd87fabf44543a190f78b1e593066c`, core submodule `0f2b0246f39594e93fcc8dde0fe0bb1b20b403f9` |        3.1.0 |           1.07 / 71.12 ms |       1,290,217 B |              561,013 B | MIT        |
| Box2D 3.3      | `box2d3-wasm@7.0.1`, wrapper commit `991de24f160a77d92a43be9270ba20c0b2ab2ef1`, core submodule `e79427d7b2e91ee3f76face15b7b219d67eef9b6` |        3.3.0 |           3.32 / 28.26 ms |       4,186,622 B |              826,798 B | MIT        |
| Rapier 3D      | `@dimforge/rapier3d-deterministic-compat@0.21.0`, source commit `b716d375efc0201003f0cd9ef7168eee0b62c177`                                |    Rapier 3D |          13.44 / 42.01 ms |      15,125,817 B |            7,820,465 B | Apache-2.0 |

All four external npm packages have zero declared runtime dependencies. A separate npm audit of the exact four pinned packages and their resolved dependency graph reported 0 info, 0 low, 0 moderate, 0 high and 0 critical vulnerabilities. Package metadata and license files were checked; Box2D wrapper/core are MIT, and the official Rapier compatibility packages are Apache-2.0.

The accepted Box2D 3.3 row is not the v6.0.0 experiment. The v6.0.0 wrapper release is explicitly marked by its upstream changelog as carrying a performance/size regression. Its Box2D 3.2 run remains under `results/diagnostic/` and is not used for selection. The current registry `latest` was `box2d3-wasm@7.0.1`, published 2026-12-11; its source submodule pins Box2D 3.3.0. The benchmark explicitly imports `/compat`; the package's default threaded loader did not complete initialization in the Bun smoke test, while the compatibility entry initializes, steps, and restores snapshots correctly.

## Median full-fixture elapsed time

Milliseconds; lower is faster. Each number is the median over 15 full-fixture measured runs. Snapshot bytes for different engines are distinct serialization formats and are not directly comparable as equivalent data structures.

| Fixture                   |   Custom TS | Rapier 2D | Box2D 3.1 | **Box2D 3.3** | Rapier 3D |
| ------------------------- | ----------: | --------: | --------: | ------------: | --------: |
| 16 bodies                 |    **1.13** |      4.52 |      2.76 |          1.93 |      4.04 |
| 64 bodies                 |    **3.41** |      8.02 |      4.09 |          4.82 |      6.65 |
| 256 bodies                |       45.16 |     15.05 |     11.83 |     **10.26** |     17.58 |
| 512 bodies                |      175.79 |     33.25 |     20.10 |     **15.97** |     40.36 |
| Dense 128-body collisions |       82.18 |     44.80 | **25.46** |         31.51 |     81.92 |
| 16 distance joints        | Unsupported |      9.18 |      4.40 |      **3.28** |     13.83 |
| 8 revolute joints         | Unsupported |     10.66 |      2.97 |      **1.97** |     26.74 |
| 12-body snapshot/replay   |        1.06 |      6.12 |      3.30 |      **2.31** |      8.21 |

The custom solver wins the smallest body-count fixtures because it avoids WASM startup and engine setup; it does not cover the joint contract and its 512-body median rises to 175.79 ms. Box2D 3.3 is faster than Rapier 2D on all eight supported fixture categories in this matrix. Box2D 3.1 is faster on the 64-body and dense-collision fixtures, while Box2D 3.3 wins the larger body-count, both joint and snapshot/replay workloads.

## p95 step latency

Microseconds per engine step, p95 across the recorded step samples:

| Fixture                   |   Custom TS | Rapier 2D | Box2D 3.1 | Box2D 3.3 | Rapier 3D |
| ------------------------- | ----------: | --------: | --------: | --------: | --------: |
| 16 bodies                 |        11.4 |      49.1 |      19.6 |   **8.0** |      51.0 |
| 64 bodies                 |        40.1 |      82.2 |      23.6 |  **14.8** |     107.4 |
| 256 bodies                |       444.6 |     192.7 |      36.7 |  **29.3** |     251.3 |
| 512 bodies                |     2,567.5 |     532.9 |      61.5 |  **48.4** |     802.3 |
| Dense 128-body collisions |       738.3 |     654.3 | **248.1** |     244.9 |   1,473.8 |
| 16 distance joints        | Unsupported |      60.9 |      22.7 |  **14.3** |      82.7 |
| 8 revolute joints         | Unsupported |      63.5 |      16.2 |   **8.1** |     162.3 |
| 12-body snapshot/replay   |         6.2 |      39.5 |      18.1 |  **11.4** |      52.8 |

## Snapshots and deterministic repeatability

- **Box2D 3.3:** native `b2World_GetSnapshot` returned byte images. The adapter restored the initial checkpoint into the existing world and compared all fixture body-state hashes. Restore matched for every supported fixture in all five isolated process rounds. Snapshot capture medians ranged from about 60.5 µs to 1.68 ms; restore medians ranged from about 61.6 µs to 1.35 ms depending on state size.
- **Rapier 2D and 3D:** native snapshots restored to exact checkpoint hashes for every supported fixture in every process round. Both candidates expose a working native snapshot path in their official deterministic compatibility bindings.
- **Box2D 3.1 wrapper 4.2.0:** the Box2D 3.1 core has snapshot APIs, but this pinned wrapper does not expose them. Its reported checkpoint is JSON body state, not a full-world native snapshot. Do not compare those byte counts as equivalent to Box2D 3.3 or Rapier snapshots.
- **Custom solver:** named body-state hashes repeat on supported fixtures, but it has no native snapshot/restore API and no joint implementation.
- All supported fixture final-state and named checkpoint hashes repeat across the five same-host runs for each candidate. This is repeatability on this Linux host; it is not a substitute for the planned multi-OS/cross-architecture verification gate.

## Decision input and remaining constraints

COX-2.6 selects Box2D 3.3.0 through the pinned `box2d3-wasm@7.0.1` compatibility entry as the canonical 2D engine. The benchmark decision and its mitigations are recorded separately in `docs/plans/evidence/coenx-phase2-engine-selection-2026-12-14.md`.

Important limitations remain explicit: Box2D's snapshot image API is experimental and may change; snapshots are runtime/version-bound and must not be persisted across engine upgrades. Durable replay should use the deterministic input log and reconstruct a world under the pinned engine version. The WASM wrapper is a community-maintained binding, so upgrades require manual source-pin, license, compatibility, security, snapshot and benchmark review. Rapier 2D remains the tested fallback candidate; it is not a second production runtime dependency.
