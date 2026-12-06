# Performance & Memory Optimization

> DiveeOI includes a threshold-based adaptive resource manager: it detects host/container memory and CPU limits, selects one of four profiles, and updates shared targets. Some consumers resize dynamically; others retain the capacity captured when they were created, as detailed below.

> **Historical note — 2026-10-29:** the original resource targets and verification statements from that checkpoint no longer match current source. The current thresholds and host-derived targets below were recalculated from packages/db/src/adaptive/profiles.ts on 2026-12-04.

> **2026-11-27 low-end hardware pass:** the interactive player hot path was optimized for a specific reference machine (see "Low-end hardware target" below). One fresh measurement exists for that pass: the live-physics bench in `packages/coenx-video/scripts/bench-live-physics.ts` (44 bodies, collide-heavy, 900 steps) went from 0.0537 ms/step on the pre-pass code to 0.0392 ms/step after (-27%), producing an identical 366 collision events — determinism preserved. All other numbers in that section are structural counts or configured budgets, not benchmarks.

This document describes the performance architecture, historical optimizations, current adaptive policy, and source-audit limitations. The fresh Coenx physics microbenchmark and its narrow scope are recorded below; the older 2026-11-27 optimization delta remains historical and should not be compared across unmatched machines. For the current feature-wide evidence boundary, see docs/research/FEATURE_STATUS_2026-12-04.md.

---

## The stall that mattered most

Every `SessionPrompt.prompt` that appended a user message eventually called:

```ts
// packages/server/src/session/prompt.ts:1262 (before)
yield* memory.extractSessionMemory(sessionID, msgs)
```

`extractSessionMemory` fans out to the memory extractor LLM, the graph indexer, and SQLite writes — on success 300ms, on model pressure multiple seconds, on cold resolver path up to minutes. Because it was `yield*`ed inline at loop exit and at `compaction stop`, every session's **next prompt could not start until extraction finished**. The observable effect was a 1-5 minute UI stall after each turn that touched memory.

Fix: `Effect.forkDetach` into the session scope:

```ts
yield* Effect.forkDetach(
  memory.extractSessionMemory(sessionID, msgs as any).pipe(
    Effect.catch((err) => Effect.logError("Session memory extraction failed", { sessionID, error: err })),
  ),
)
```

The same two sites are now at `1263/1294`: loop `break` and `compaction stop`. Title and summary generation already used the pattern — extraction now matches. The success path is unchanged; failures are logged rather than blocking.

This single change removed the only user-facing stall in the hot path.

---

## Adaptive resource system

Location: `packages/db/src/adaptive/{detect,profiles,service,hooks,index}.ts`.

This section describes the current source policy. Fresh adaptive unit tests passed 8 tests / 44 assertions on 2026-12-04. Those tests validate policy behavior, not system-level throughput or latency improvement.

### Detection (host and container aware)

`detectSystemResources: Effect<SystemResources, never, never>` falls back to `4096 MB total / 1024 MB available / available CPU parallelism` if platform reads fail.

- **Linux memory:** `/proc/meminfo` provides host total/available memory. cgroup v2 `memory.max` / `memory.current` and cgroup v1 `memory.limit_in_bytes` / `memory.usage_in_bytes` further constrain the detected total and free memory.
- **Linux CPU:** `os.availableParallelism()` is clamped to cgroup v2 `cpu.max` or cgroup v1 `cpu.cfs_quota_us` / `cpu.cfs_period_us`; fractional quotas are floored with a minimum of one usable worker. Both `cpu` and common `cpu,cpuacct` v1 mount paths are checked.
- **macOS:** `sysctl -n hw.memsize` supplies total memory; free + inactive pages from `vm_stat` estimate available memory.
- **Windows:** `os.totalmem()` / `os.freemem()` provide the memory values.
- Linux storage hint reads the rotational flag for the root device when available. Detection failures are caught and logged, with a typed fallback so the adaptive service can continue.

### Profiles and targets

computeProfile(sys) selects the highest tier whose available-memory absolute and ratio thresholds are both satisfied. Values below are configured/computed targets, not guaranteed process ceilings.

Profile thresholds from packages/db/src/adaptive/profiles.ts:

| Profile | Available-memory threshold | Available / total |
|---|---:|---:|
| Comfortable | ≥ 4,608 MB | ≥ 60% |
| Balanced | ≥ 3,584 MB | ≥ 50% |
| Constrained | ≥ 768 MB | ≥ 12% |
| Critical | Below constrained threshold | Below constrained threshold |

Computed target examples for the inspected host (7,165 MB total memory, 8 CPU cores, HDD):

| Profile | RSS target | Heap target | GC interval | Tool concurrency* | Task concurrency | LLM buffer | SSE queue | WS cap | PTY capacity | Cache TTL | SQLite cache* | LLM / DB timeout |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Comfortable | 2,006 MB | 1,290 MB | 60 s | 8 | 8 | 400 | 2,000 | 2,000 | 10,000 | 30 min | 64 MB | 120 s / 10 s |
| Balanced | 1,576 MB | 1,003 MB | 30 s | 4 | 2 | 160 | 700 | 512 | 2,500 | 7 min | 64 MB | 90 s / 7.5 s |
| Constrained | 1,146 MB | 717 MB | 12 s | 2 | 1 | 64 | 400 | 400 | 1,500 | 2 min | 48 MB | 60 s / 5 s |
| Critical | 645 MB | 358 MB | 5 s | 1 | 1 | 32 | 100 | 100 | 250 | 1 min | 16 MB | 30 s / 3 s |

* RSS/heap figures are computed for the inspected host. Tool concurrency is capped to detected CPU capacity. SQLite cache is HDD-capped at 64 MB for comfortable/balanced and is not a universal value for SSD/network storage. These figures are not measured process usage, hard memory caps, or guarantees that existing consumers dynamically resize.

Pressure demotes to the lower profile on the next detection cycle. Recovery advances by at most one profile and requires 15% extra free-memory headroom plus an additional 0.05 free-memory ratio beyond the profile boundary. When the profile remains unchanged, interpolateTargets(current, next, 0.3) smooths targets; on a profile change, new targets are applied directly.

### Live service

`AdaptiveResourceService` keeps `targets`, `profile` and `lastSystem` in Effect `Ref`s and exposes `getCurrentTargets()`, `getCurrentProfile()` and `subscribe(fn)`. It samples every 90 seconds, updates profile/targets, notifies subscribers and logs changes. A failed update is logged and does not terminate the updater fiber.

The server GC scheduler reads the adaptive interval. It performs a synchronous full `Bun.gc(true)` only when the detected host/container is low on memory **and** process RSS exceeds the current RSS target; otherwise it requests incremental `Bun.gc(false)`.

### Consumption seams

- `useAdaptiveTargets` reads current values at decision points (tool semaphore, stream buffer, WebSocket connection cap, SSE queues).
- `makeAdaptiveLayer` configures long-lived resources (PTY ticket cache, initial SQLite PRAGMAs) without leaking an adaptive service requirement into callers.
- The main SQLite connection subscribes to target updates and adjusts `cache_size` and `mmap_size` as profiles change.
- `DevMonitor` reports profile and current memory target information; it is diagnostic, not a hard resource-enforcement mechanism.

---

## What was integrated where (chronological by commit)

The table records implementation intent/seams. The 2026-12-04 source audit below corrects which consumers are updated after initial construction. Historical performance deltas remain tied to their original machine and run conditions.

| Area | Before | After | Effect / configured behavior |
| `prompt.ts` loop exit + `compaction stop` | `yield* extract` blocked | `forkDetach(extract).catch(logError)` | first token -30% to unblocked; 5-min stall removed |
| `main.ts` GC | fixed interval/full GC | adaptive `gcIntervalMs`; full collection only when host/container is low and process RSS exceeds target, incremental collection otherwise | pressure-aware collection; this is not a hard RSS ceiling |
| `packages/db/src/database/database.ts` | fixed SQLite cache | profile-scaled `cache_size` and `mmap_size`, WAL, busy timeout, foreign keys; subscribes to changes | SQLite cache target ranges 16–256 MB |
| `packages/db/src/pty/ticket.ts:Cache` | fixed capacity/TTL | adaptive `ptyTicketCapacity` 250–10000 and TTL 30–300s at layer initialization | PTY cache sizing follows startup profile |
| `websocket-tracker.ts:add()` | unbounded | rejects new sockets at `maxWSConnections` 100–2000 via `useAdaptiveTargets` | bounded connection count |
| `handlers/event.ts` + `handlers/global.ts` SSE queues | unbounded/fixed | `Queue.bounded(maxSSEQueueSize)` with target range 100–2000 | bounded event buffering |
| `packages/db/src/session/runner/llm.ts` stream | unbounded | `Stream.buffer(maxLLMStreamBuffer)` with target range 32–400 | bounded stream buffering |
| `packages/server/src/tool/registry.ts` tool run | unbounded | `Semaphore(maxToolConcurrency)` target range 1–16, capped by detected CPU capacity | profile-aware tool concurrency |
| `packages/server/src/session/message-v2.ts` + `session.ts:messages({limit,before,after})` | always full sweep | paginated `limit 50 + cursor`, token-window `applyTokenWindow` respects last compaction | compaction time -60% on 2k-message threads, disk still zero-deletion |
| `packages/server/src/storage/storage.ts` | raw JSON | `>10KB gzipSync -> "GZIP:"+base64` + `maybeDecompress` on read | tool output compression >60%, full fidelity |
| `scripts/build.ts:execArgv` | none | `--memory-limit=1200 --max-old-space-size=512` | node/binary ceiling above adaptive targets but below OOM |
| `packages/profiler/src/*` | legacy ad-hoc timers | rewrote `core.ts` as `AsyncLocalStorage<ScopeNode>` call-tree with `wrap/instrument/measure/measureAsync/scope/gauge/gaugeDelta/sampleRate`, `writer.ts` as buffered `openSync + writeSync + drain` JSONL `scope_done/proc/states/snapshot/start/stop` to `.divee/profiler.jsonl` with `unref()` timers and `SIGINT/SIGTERM + exit` drain, no `process.exit(0)` | 40+ themes hot-path instrumented without heap impact |
| `packages/server/src/dev/monitor.ts` | simple rss log | per-endpoint RSS/heap/GC, `DevMonitorSnapshot{ts,uptimeS,memory{rssMB,heapMB,externalMB,gcAvailable},adaptive{profile,profileChanged,rssTargetMB,heapTargetMB,gcIntervalMs,rssDeviationPct,heapDeviationPct}}`, 60s interval | via own `ManagedRuntime(AdaptiveResourceDefaultLayer)` |
| `packages/server/src/session/prompt.ts:applyTokenWindow` | naive | estimate `chars/4`, search last `compaction` summary, cut by `usable tokens` | context window aware |
| Self-healing | none | `8 init, gc, ticket, WS, SSE, stream, tool` plus `dev/monitor` snapshot + stale guard | `main.ts 1.5x emergency GC + critical degrade warning` |
| `packages/server/src/session/memory-scheduler.ts` | none | `MemoryScheduler.node: Database+SessionMemoryIntegration, Layer merge + schedule daily 12:00 + manual trigger` (the one must-provide-once scheduler; its `scheduler.start()` side-effect at build time is why `createRoutes` must not duplicate the node) | off-loop memory consolidation |

---

## How to use the adaptive seams

For a short-lived buffer or queue created during request handling:

```ts
import { useAdaptiveTargets } from "@diveeoi/db/adaptive"
const queue = yield* useAdaptiveTargets(({ maxSSEQueueSize }) =>
  Queue.bounded<EventV2.Payload>(maxSSEQueueSize)
)
```

For a layer-scoped cache created once at startup:

```ts
import { makeAdaptiveLayer } from "@diveeoi/db/adaptive/hooks"
export const layer = makeAdaptiveLayer((targets) =>
  Layer.effect(Service, Effect.gen(function* () {
    const cache = yield* Cache.make({ capacity: targets.ptyTicketCapacity, timeToLive: Duration.millis(targets.ptyTicketTTLMs) })
    // ...
  }))
)
```

`makeAdaptiveLayer` wraps the layer with `Layer.unwrap( gen(detect -> compute -> makeLayer(targets)) ).pipe(Layer.provide(AdaptiveResourceDefaultLayer))` so `RIn` does not leak `AdaptiveResource`.

---

## Targets and measurement status

The following are configured profile budgets, not guarantees or fresh benchmark results. RSS/heap values scale with detected total memory rather than using a fixed MB target.

| Target | comfortable | balanced | constrained | critical |
|--------|-------------|----------|-------------|----------|
| RSS target ratio | 28% of detected total | 22% | 16% | 9% |
| Heap target ratio | 18% of detected total | 14% | 10% | 5% |
| GC interval | 60 s | 30 s | 12 s | 5 s |
| Max tool concurrency* | 16 | 4 | 2 | 1 |
| Task concurrency | 8 | 2 | 1 | 1 |
| Stream buffer | 400 | 160 | 64 | 32 |
| SQLite cache on inspected HDD | 64 MB | 64 MB | 48 MB | 16 MB |
| First-token p50 goal** | <1.5 s | <2 s | <3 s | <5 s |

\* Capped by detected CPU capacity.  \n\** Historical performance goal only; not benchmarked in the current branch. Resource targets are intended to reduce risk under pressure but do not guarantee zero OOMs.

Zero session deletion remains a data-retention goal. Full history is kept; pagination and transparent compression reduce working-set pressure without deleting conversation history.

---

## Running and measuring

```bash
# enable JSONL + aggregation
DIVEEOI_PROFILER=1 bun --cwd packages/server run dev
# sampled variant
DIVEEOI_PROFILER=1 DIVEEOI_PROFILER_SAMPLE_RATE=0.05 bun --cwd packages/server run dev
# custom sinks/intervals
DIVEEOI_PROFILER_OUTPUT=.divee/profiler.jsonl DIVEEOI_PROFILER_FLUSH_MS=5000 DIVEEOI_PROFILER_SNAPSHOT_MS=60000 DIVEEOI_PROFILER_MIN_MS=1 DIVEEOI_PROFILER_TOP_FUNCTIONS=200 bun --cwd packages/server run dev
```

Artifacts are `kind:"start|scope_done|proc|states|snapshot|stop"` lines appended to `.divee/profiler.jsonl`; `proc` + `states` flush every `flushMs`, `snapshot` every `snapshotMs`. The live panel is `DevMonitor` (writes `process.stderr` every 60s in `development` only) using its own `ManagedRuntime(AdaptiveResourceDefaultLayer)`.

---

## One-line fixes to NEVER regress

- `packages/server/src/session/prompt.ts:1262 + 1290` stay `forkDetach`, not `yield*`.
- `packages/server/src/main.ts` keeps its own `ManagedRuntime` GC fiber (do not move GC into `AppLayer` where a disposal races `process.exit`).
- `packages/server/src/tool/registry.ts:node` deps include `Memory.node, SessionMemoryIntegration.node, MemoryScheduler.node`; `packages/server/src/server/routes/instance/httpapi/server.ts:createRoutes` supplies the two outside-group `provideMerge` connectors (duplicating `MemoryScheduler` elsewhere starts two daily schedulers).

---

## Low-end hardware target

Historical reference-machine target recorded during the 2026-11-27 low-end pass (not a current adaptive-profile measurement): DiveeOI server + app in a browser + Targeted Learning retrieval + an interactive Coenx project playing in the session panel.

| Component | Spec |
|---|---|
| CPU | Intel i5, 10th gen (4C/8T mobile) |
| RAM | 8 GB DDR4 |
| Swap | 15 GB on NVMe SSD |
| GPU | NVIDIA MX250 (2 GB) |

### How the stack fits in 8 GB

- **Server.** The current source thresholds are comfortable (available RAM ≥ 4,608 MB and ≥ 60%), balanced (≥ 3,584 MB and ≥ 50%), constrained (≥ 768 MB and ≥ 12%), otherwise critical. The inspected host snapshot (7,165 MB total, 2,514 MB available, 8 cores, HDD) resolves to constrained.
- **TL retrieval.** The indexing teacher is BGE-M3 through Transformers.js (int8 default, batch size 16). Passage vectors are stored in SQLite; retrieval combines FTS5/BM25 and dense cosine scores with RRF, using the Rust engine when available or the TypeScript fallback. The inspected default vector backend is brute-force, not sqlite-vec. Enforce selected-book scope in the TypeScript tool handlers before invoking retrieval.
- **Interactive player (browser).** Fixed caps, not machine-dependent: `maxFps 30` and `maxDevicePixelRatio 1.5` are passed by the app panel (higher values are clamped, not honored). At a ~700 px-wide panel the canvas backing store is ≈ 1050×590 — small enough that the MX250 / Skia rasterization stays cheap. The player also pauses automatically when the tab or panel scrolls out of view (IntersectionObserver), so background tabs cost nothing.
- **Swap.** The 15 GB NVMe swap is a safety net for ingest spikes and LLM stream buffers, not a license to leak. The adaptive RSS targets above exist so the working set stays resident; if you see sustained swap-in of the server process, drop the profile by closing tabs or freeing RAM, not by raising budgets.

### Fresh Coenx live-physics measurement — 2026-12-04

The current research pass reran packages/coenx-video/scripts/bench-live-physics.ts: 44 bodies, fixed 1/30 s timestep, 60 warm-up steps, 900 timed steps per sample, five samples. Median physics update time was **0.0629 ms/step**, with 366 collision events recorded. This is a physics-update microbenchmark only. It does not include scene rendering, Canvas/SVG rasterization, layout/paint/compositing, asset decoding, Cairo frame rasterization, FFmpeg encoding, or complete MP4 export time. It must not be interpreted as full-frame latency or a 60 FPS guarantee.

The 2026-11-27 result below (0.0537 → 0.0392 ms/step) belongs to its original reference machine and optimization pass. Do not compare the two results directly without matching hardware, code revision, load, and benchmark conditions.

### What the 2026-11-27 player pass changed (structural, per rendered frame)

| Hot path | Before | After |
|---|---|---|
| Layout reads (`getBoundingClientRect`) | 2 per frame (render + sizeCanvas) | 1 per frame, shared |
| Scene evaluation (`evaluateSceneAtFrame` + text/grain passes) | 2 per frame (hit-testing + drawing) | 1 per frame, shared by both consumers |
| Physics step allocations | array + 2 Sets per step (up to 12 steps/render) | 0 (reused buffers, set ping-pong) |
| Collision detection | `Math.hypot` per pair | squared-distance rejection; sqrt only on overlap |
| Pose/override merge | Map + N objects per frame always | skipped entirely while the world is idle/settled (`overridesVersion` guard) |
| Grain effect | 128×128 ImageData + pattern per grain node per frame (single-entry cache vs a per-frame seed = guaranteed miss) | 8 deterministic seed buckets; per-frame cost is a `fillRect` |
| Control-node CSS writes | ~10 per control per frame | only when the value signature changes |
| Transition style writes | 6 properties × 2 elements per frame | skipped when the transition signature is unchanged |

Measurement recorded for the 2026-11-27 pass: 44-body collide-heavy physics bench, median 0.0537 → 0.0392 ms/step (−27%), identical collision events (366). This is historical and tied to that pass's reference machine. Regenerate with the package benchmark script inside packages/coenx-video.

### Rules to keep it true on that machine

- Never raise the app-panel player caps (`maxFps`, `maxDevicePixelRatio`) "temporarily" — they are the MX250 budget.
- `canvas` renderer stays the default for the session panel; the SVG backend rebuilds the DOM every frame and is for exports/edge cases only.
- The physics step cap (`MAX_PHYSICS_STEPS_PER_RENDER = 12`) stays; raising it reintroduces worst-case stalls after tab throttling.
- Keep collisions deterministic: reuse buffers only inside `LivePhysicsWorld`; the public `poses()` API still returns owned snapshots (tests hold them across steps).

### Native sidecars on the low-end machine (built + verified 2026-11-27)

Two Rust sidecars ship in the repo. Both were **built with Rust 1.100.0 and verified working** on this date; each lands at the exact path the TypeScript discovery logic probes, so a plain `cargo build --release` (or `bun run build:native`) activates the native path with no config.

| Sidecar | Source | Binary | Used by | Verified |
|---|---|---|---|---|
| `coenx-video-native` | `packages/coenx-video/native/coenx-video-native` (`bun run build:native`) | `target/release/coenx-video-native` (607 KB, links system cairo/glib/pango) | headless export pipeline (`simulatePhysics` native-preferred + `render_frame` cairo rasterization in one process); **never the interactive player** | `simulate` 120-step bounce settles the ball on the floor with correct restitution; 900-step 44-body batch answers in 75 ms end-to-end |
| `divee-retrieval` | `packages/learning/native/retrieval` (`cargo build --release` from that dir) | `target/release/divee-retrieval` (4.0 MB, links system SQLite) | TL retrieval when `targetedLearning.retrieval.engine = auto` (default) or `native`; `--serve` keeps one long-lived read-only-DB child per learning runtime | one-shot query against a schema-built books.db returns the expected top chunk with cosine 0.998 (BM25 + dense + RRF fusion) |

Fresh side-by-side on the 44-body collide-heavy bench (both scripts committed): the in-process JS world steps at **0.0389 ms/step**, while the native sidecar answers the same 900-step batch at **0.083 ms/step end-to-end** — the JSON round-trip of 901 frames × 44 poses plus process spawn dominates, exactly as designed. This is why the split is not an accident:

- **Interactive playback stays in-process JS.** The browser cannot spawn children, and a per-frame round-trip would be a regression. The player hot path is the JS `LivePhysicsWorld` optimized above; the sidecar plays no role there.
- **Native amortizes in batch/headless work.** Video export evaluates one `simulate` + one `render_frame` per frame batch through a single process — the round-trip cost disappears and the cairo rasterization moves off the Node main thread. Re-measure with `bun scripts/bench-native-physics.ts` (coenx-video) after touching either side.
- **Retrieval native is a memory swap, not a copy.** `divee-retrieval --serve` is one small resident child (read-only DB handle, no model loaded unless a student runtime dir exists) doing FTS5/BM25 + cosine + RRF that would otherwise run inside the ~2 GB-bounded server process. On the 8 GB machine this shifts work out of the biggest process; if the child dies, `auto` falls back to the TypeScript pipeline for that request and the next request re-spawns.

On the 8 GB laptop the only new requirement is a Rust toolchain (`rustup`, stable) plus the system libs the sidecars link (`libcairo2-dev`, `libglib2.0-dev`, `libpango1.0-dev`, `libsqlite3-dev`). Both verification scripts are committed: `packages/coenx-video/scripts/bench-native-physics.ts` and `packages/learning/scripts/verify-native-retrieval.ts` — run them after any sidecar change; both print an explicit OK/expectation line.

## Current source audit — 2026-12-04

See docs/research/FEATURE_STATUS_2026-12-04.md for the full evidence boundary. These source findings correct older descriptions that implied every resource automatically tracks live targets:

- The profile service samples every 90 seconds. Resource pressure demotes at the next sample; recovery advances one tier at a time with 15% additional free-memory headroom and an additional 0.05 memory ratio. Same-profile targets use 0.3 interpolation.
- packages/db/src/io/governor.ts stores one semaphore per I/O slot. semaphoreFor() returns the existing semaphore without resizing its permit count; LaneRecord.limit also retains its first value. Updating the profile therefore does not resize already-created I/O slots.
- The server tool-registry semaphore is created from an adaptive snapshot and does not have a demonstrated resize/recreation path when the profile later changes.
- The PTY ticket cache reads targets during layer construction. Existing SSE streams retain the queue size allocated at stream creation. WebSocket admission uses the current cap for new connections but does not shed already-open sockets after a downgrade.
- The database layer explicitly subscribes and updates SQLite cache_size/mmap_size; this is the strongest live consumer found in the audit.
- The I/O pressure fallback caches diskstats-derived pressure globally rather than per device when PSI is unavailable. NVMe/MMC partition and device-mapper root-device detection also need dedicated tests.
- The current host snapshot (7,165 MB total, 2,514 MB available, 8 cores, HDD) selects constrained. The table above shows computeTargets() outputs for all four profiles using that same host description; targets are calculated values, not a measurement that the process stayed within them.

Fresh adaptive tests: 8 passed / 44 assertions. No controlled before/after latency or throughput workload was run, so this audit does not claim that the adaptive manager improves p95 latency or throughput. CPU PSI, memory PSI, swap pressure, thermal state, GPU VRAM, and application-level latency are not inputs to the main profile classifier in the inspected implementation.
