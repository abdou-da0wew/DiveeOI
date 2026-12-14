# COX-2.5 — Physics dependency, license, determinism and upgrade review

- **Recorded:** 2026-12-14 (Africa/Cairo)
- **Status:** PASS for the pinned benchmark candidates; upgrade gates recorded.

## Pinned dependency inventory

| Package                                                       | Exact version                              | Source commit                              | License    | Declared runtime dependencies |
| ------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------ | ---------- | ----------------------------: |
| `box2d3-wasm` (Box2D 3.1 candidate)                           | 4.2.0                                      | `e41bdb94f6dd87fabf44543a190f78b1e593066c` | MIT        |                             0 |
| `box2d3-wasm-v7` alias of `box2d3-wasm` (Box2D 3.3 candidate) | 7.0.1                                      | `991de24f160a77d92a43be9270ba20c0b2ab2ef1` | MIT        |                             0 |
| Box2D 3.1 submodule for wrapper 4.2.0                         | `0f2b0246f39594e93fcc8dde0fe0bb1b20b403f9` | core commit                                | MIT        |                           N/A |
| Box2D 3.3 submodule for wrapper 7.0.1                         | `e79427d7b2e91ee3f76face15b7b219d67eef9b6` | core commit                                | MIT        |                           N/A |
| `@dimforge/rapier2d-deterministic-compat`                     | 0.21.0                                     | `b716d375efc0201003f0cd9ef7168eee0b62c177` | Apache-2.0 |                             0 |
| `@dimforge/rapier3d-deterministic-compat`                     | 0.21.0                                     | `b716d375efc0201003f0cd9ef7168eee0b62c177` | Apache-2.0 |                             0 |

All package manifests and shipped license files were inspected. MIT and Apache-2.0 are permissive licenses; this review found no copyleft dependency in the candidate graph. Rapier packages are the official Dimforge JavaScript/WASM bindings. Box2D itself is the official core engine, while `box2d3-wasm` is a separately maintained community wrapper around that core.

## Security and package health

A temporary npm audit project was created with the four exact external candidate package pins. `npm install --package-lock-only --ignore-scripts` resolved the graph and `npm audit --omit=dev --json` reported:

- info: 0
- low: 0
- moderate: 0
- high: 0
- critical: 0
- Total reported vulnerabilities: 0

The resolved graph has no transitive runtime packages beyond the four direct candidate packages. A clean audit is point-in-time evidence, not a guarantee that future releases or vulnerabilities will not appear.

## Determinism and snapshot guarantees

- Box2D's own FAQ documents cross-platform determinism beginning with Box2D 3.1, assuming consistent precision. The selected Box2D core version is 3.3.0.
- Box2D's world snapshot API captures full simulation state, but official Box2D documentation marks the snapshot API and image format experimental and warns the format may change. The snapshot omits application hooks and user data. The wrapper's v7.0.1 compatibility build exposes byte-image snapshot/restore functions; all eight fixture paths restored the selected checkpoint hash in all five isolated process rounds.
- Rapier provides dedicated `*-deterministic` builds with an explicit cross-platform deterministic execution guarantee. The selected `-compat` variant embeds WASM in the JS package to improve bundler compatibility. Rapier 2D and 3D snapshot restore/hash tests also passed every fixture/process round.
- Same-host repeated hashes have been measured. Linux/Windows/ARM cross-architecture execution remains a later verification gate; it is not claimed complete here.

## Current release and maintenance assessment

- At the time of this review, the npm registry `latest` tag for `box2d3-wasm` was 7.0.1, published 2026-12-11. Its exact npm `gitHead` is `991de24f160a77d92a43be9270ba20c0b2ab2ef1`; its source submodule is Box2D 3.3.0 at `e79427d7b2e91ee3f76face15b7b219d67eef9b6`.
- The v7.0.1 wrapper commit was pushed on 2026-12-11 and adds the current Box2D binding updates. It is a small community wrapper project, so maintainership risk is higher than the official Rapier bindings and the Box2D core itself.
- The npm-published v6.0.0 build was tested as a diagnostic candidate, but upstream's changelog explicitly says not to use v6.0.0 because it carries the performance/size regression introduced in v5.0.0. It is excluded from selection; the current matrix uses v7.0.1.
- Rapier's npm deterministic compatibility packages are at 0.21.0, published from the official Dimforge repository. They have a more direct project-maintenance path, but their measured package/runtime asset and fixture costs are higher on this host.

## Required upgrade policy

1. Pin exact package versions and commit the lockfile. Do not use caret/range versions for the canonical physics engine.
2. For each candidate upgrade, verify the npm `gitHead`, upstream core/submodule commit and core version; inspect changelog and breaking changes before updating.
3. Recheck package license fields and license files, runtime dependency graph and `npm audit` before accepting an upgrade.
4. Rerun all eight deterministic fixtures in isolated, order-rotated processes; compare state hashes, p50/p95/p99, import/init, memory observations and asset sizes.
5. Rerun browser/Bun/packaged `.coenx4`/MP4 parity and all native snapshot restore tests.
6. Treat Box2D snapshot bytes as ephemeral and version-bound. Do not persist them across engine/wrapper upgrades or promise cross-version compatibility. Durable replay must be based on the deterministic input log and a fresh world under the pinned engine version.
7. Require multi-OS/cross-architecture verification and a documented migration/rollback plan before a production version bump.

**Acceptance:** The current exact pins pass package audit and license review, and have tested deterministic fixture/snapshot behavior. COX-2.5 is complete. The Box2D experimental snapshot warning and community-wrapper maintenance risk are accepted only with the above constraints and the selection rationale in the COX-2.6 decision record.
