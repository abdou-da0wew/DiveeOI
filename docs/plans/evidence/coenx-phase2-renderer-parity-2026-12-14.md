# Phase 2.4 — Browser, Bun, packaged player and MP4 physics parity

**Recorded:** 2026-12-14 (Africa/Cairo)
**Task:** COX-2.4
**Status:** PASS
**Fixture:** `packages/coenx-video/test/physics/parity-fixture.ts`
**Test:** `packages/coenx-video/test/physics/renderer-parity.test.ts`

## Acceptance matrix

| Path | Exercised implementation | Acceptance result |
|---|---|---|
| Bun live | `LivePhysicsWorld` stepped 30 times at 1/30 s | Exact numeric pose/velocity reference |
| Bun fallback bake | `simulatePhysicsFallback` | Position and velocity equal live to 9 decimal places |
| Bun standard bake simulation | `simulatePhysics` default selection (installed Rust native sidecar present on this host) | Position and velocity equal live to 9 decimal places |
| Development browser | Compiled `compileInteractiveProject` Canvas player, headless Chrome, fixed 30 Hz test clock | Frame-30 ball pixel centroid within 1.25 stage px on each axis |
| Packaged browser | `packCoenx` → `.coenx4` → `unpackCoenx` → actual embedded `player.html`, headless Chrome | Frame-30 ball pixel centroid within 1.25 stage px on each axis |
| MP4 bake | `renderStandardVideo`, decode frame 30 from the produced H.264 MP4 using FFmpeg | Frame-30 ball pixel centroid within 1.25 stage px on each axis |

The fixture is a 320×180, 30 fps composition with a moving circle, gravity, and a static floor. Both browser paths execute the real player and advance its `requestAnimationFrame` loop on a deterministic 30 Hz test clock. The packed path uses the actual `.coenx4` standalone player, not an in-memory composition passed directly to the development runtime.

The video assertion decodes the generated MP4 frame back to RGB and measures the centroid of the ball's unique fill color. The pixel-space tolerance accommodates anti-aliasing, scale mapping and H.264 quantization; the in-memory simulation comparison is numeric and much tighter.

## Mismatch found and corrected

The first cross-path probe found a small but real impact divergence. `LivePhysicsWorld` used a positional collision-separation slop of `0.01 px`, while the TypeScript fallback and Rust native sidecar used `0.001 px`. At frame 30, the live path therefore ended at y=`120.13` while the bake paths ended at y=`120.121`.

The interactive solver now uses the same `POSITION_CORRECTION_SLOP = 0.001` as the fallback and native sidecar. The direct live/fallback/native test then matched positions and velocities to 9 decimal places through the collision. This is a behavioral fix, not a widened tolerance.

## Verification

From `packages/coenx-video`:

```sh
bun test test/physics/renderer-parity.test.ts
bun test
bun run typecheck
bun run lint
bunx --bun prettier --check src/physics/live.ts test/physics
```

- Focused parity suite: 3 passed, 0 failed, 21 assertions.
- Full package test suite: passed.
- Package typecheck: passed.
- Package lint: 0 errors; one pre-existing unused `MOLECULES` warning remains in `scripts/bench-live-physics.ts` and is unrelated to this task.
- Prettier check: passed.

## Scope and limitations

This proves parity for the included 2D physics fixture and current Canvas player/standard MP4 paths on this host. It does not prove every visual node, collision topology, browser engine or every frame of every composition is pixel-identical. The physics engine decision remains blocked on COX-2.5 dependency/license/determinism/upgrade review and COX-2.6 canonical adapter selection. The Box2D 3.1 wrapper's missing native snapshot binding remains an explicit decision input.
