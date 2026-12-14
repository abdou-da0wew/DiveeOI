# COX-2.6 — Canonical 2D physics engine selection

- **Recorded:** 2026-12-14 (Africa/Cairo)
- **Decision:** Select Box2D 3.3.0 through `box2d3-wasm@7.0.1` as the canonical 2D engine.
- **Scope:** Architecture/benchmark selection only. Production runtime adapter integration belongs to Phase 5; this decision does not add a second production physics runtime dependency.

## Why Box2D 3.3.0

The accepted five-candidate matrix ran the same eight fixture scenarios in five isolated, order-rotated process rounds with 15 measured runs per candidate/fixture. Box2D 3.3.0 is the fastest external 2D candidate in every measured category in this matrix:

- 16 / 64 / 256 / 512-body medians: 1.93 / 4.82 / 10.26 / 15.97 ms.
- Dense 128-body collision: 31.51 ms.
- Distance-joint chain: 3.28 ms.
- Revolute-joint chain: 1.97 ms.
- Snapshot/replay fixture: 2.31 ms.

Rapier 2D's corresponding medians are 4.52 / 8.02 / 15.05 / 33.25 ms, 44.80 ms, 9.18 ms, 10.66 ms and 6.12 ms. Box2D 3.3 also has an explicit measured runtime JS/WASM footprint of 826,798 bytes, versus 6,191,471 bytes for Rapier 2D compatibility build. Both have exact native snapshot restore hashes across all five process rounds.

The current custom solver still wins the smallest 16- and 64-body fixtures due to its lack of WASM startup/setup, but it does not support joints and its median rises to 175.79 ms at 512 bodies. It cannot be the single canonical engine for the defined 2D contract. Box2D 3.1 remains a useful historical comparison, but its v4.2.0 wrapper does not expose the native snapshot API even though the core does.

## Accepted trade-offs and constraints

- Box2D 3.3's native snapshot API is experimental. Its snapshot byte format may change and snapshots omit application hooks/user data. The application must treat these images as same-version, in-memory checkpoints only. Do not persist or exchange them across engine upgrades. Use the deterministic input log to reconstruct worlds after restart or version change.
- `box2d3-wasm` is a community-maintained wrapper, not the official Box2D core project. The selected package is exactly pinned to v7.0.1 and its Box2D submodule exactly pins 3.3.0. Upgrade only through the COX-2.5 review gates.
- The benchmark uses the `/compat` entry explicitly. The package's default threaded loader did not complete initialization in the Bun environment; the compatibility entry completed initialization and all fixture/snapshot tests. Production packaging must keep the matching compatibility WASM assets together and test the real browser/runtime loader.
- Cross-platform determinism is documented by Box2D as a core feature since 3.1, but this benchmark only verifies repeated runs on one Linux x64 host. Phase 7 must run the fixture/replay hashes on target OS/architectures before release.
- Rapier 2D 0.21.0 remains the fallback candidate if Box2D wrapper maintenance, API compatibility, snapshot changes or cross-platform QA fail the upgrade gates. It must not be included as a second production runtime engine unless a separate evidence-backed architecture decision requires it.

## Production boundary

This task selects the canonical engine. It does not integrate Box2D into `LivePhysicsWorld`, switch the standard renderer, or add it to the application runtime dependency graph. Those changes belong to the canonical adapter and fixed-step integration tasks in Phase 5 after the scene schema work in Phase 3. The benchmark package remains the only place with candidate dependencies at this point.

**Decision outcome:** COX-2.6 PASS. Use Box2D 3.3.0 / wrapper 7.0.1 as the one canonical 2D engine candidate for Phase 5 integration, with version-bound in-memory snapshots and the explicit upgrade gates above.
