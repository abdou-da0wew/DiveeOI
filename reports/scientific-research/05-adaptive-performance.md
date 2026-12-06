# Adaptive Performance: Feedback Control, Resource Profiles, I/O Pressure, and Runtime Enforcement

## 1. Abstract

Adaptive Performance is a real DiveeOI subsystem implemented under `packages/db/src/adaptive`, with a related I/O governor under `packages/db/src/io`. It detects machine and container resources, classifies the environment into one of four profiles, derives resource targets, and exposes those targets to database, tool, task, stream, queue, and cache consumers. The I/O governor separately samples pressure and constrains heavy filesystem operations.

This design is related to self-adaptive software and feedback-control systems. However, the current implementation is primarily a threshold-based resource-profile controller, not a predictive performance optimizer. It does not learn a workload model or continuously optimize user-perceived latency. More importantly, several consumers create fixed semaphores or caches from a snapshot of the current profile; those objects do not necessarily resize when the profile later changes.

## 2. Scientific foundation: self-adaptive systems

A self-adaptive system monitors its environment and internal state, analyzes whether current behavior satisfies its objectives, plans an adaptation, and executes the change. A widely used reference model is MAPE-K [R13]:

- **Monitor:** collect system and workload measurements.
- **Analyze:** determine whether current conditions violate a goal or require a different configuration.
- **Plan:** select an adaptation action.
- **Execute:** apply the new configuration.
- **Knowledge:** retain models, thresholds, history, and constraints used by the loop.

Feedback control is useful because resource conditions change over time. However, a controller needs a measurable objective, a sufficiently reliable signal, and an adaptation action that really changes the system. If a profile variable changes but the active semaphore does not, the controller has changed its knowledge state without changing the resource that matters.

Research on self-adaptive systems and runtime resource management also emphasizes stability and measured adaptation policies [R14, R15]. A controller that reacts too quickly to noisy measurements can oscillate between configurations. Hysteresis and rate limiting reduce oscillation, but excessive delay can leave a system overloaded for too long.

## 3. DiveeOI architecture

### 3.1 Resource detection

Source: `packages/db/src/adaptive/detect.ts`.

The detector returns:

- Total memory.
- Available memory.
- Usable CPU cores.
- Operating-system platform.
- Storage class hint (`hdd`, `ssd`, or `unknown`).

**Linux:** reads `/proc/meminfo`; then constrains host memory with cgroup v2 `memory.max`/`memory.current` or cgroup v1 `memory.limit_in_bytes`/`memory.usage_in_bytes`. CPU capacity is based on `os.availableParallelism()` and cgroup CPU quota [R17].

**macOS:** reads `hw.memsize` using `sysctl`; free plus inactive pages from `vm_stat` are used as an available-memory estimate.

**Windows:** uses Node's `os.totalmem()` and `os.freemem()`.

**Linux storage:** attempts to inspect the rotational flag for the device backing the root filesystem.

If detection fails, a conservative typed fallback is used: 4096 MB total, 1024 MB available, detected CPU parallelism, and unknown storage.

### 3.2 Four resource profiles

Source: `packages/db/src/adaptive/profiles.ts`.

| Profile | Minimum free memory | Minimum free ratio | Memory interpretation |
|---|---:|---:|---|
| Comfortable | 4608 MB | 60% | High headroom |
| Balanced | 3584 MB | 50% | Moderate/high headroom |
| Constrained | 768 MB | 12% | Limited headroom |
| Critical | 0 MB | 0% | Emergency/minimal tier |

The profile classifier requires both the absolute free-memory threshold and the free-memory ratio threshold. The thresholds are hard-coded configuration, not learned from benchmark data in the inspected implementation.

### 3.3 Hysteresis

When memory pressure worsens, the service moves to the lower profile immediately at the next detection cycle. Recovery is slower: it moves upward by one profile at a time and requires 15% additional free-memory headroom and 0.05 additional free-memory ratio beyond the target tier's threshold.

This asymmetry is a standard anti-oscillation technique. It reduces repeated growth/shrink cycles when memory availability fluctuates near a boundary.

### 3.4 Target calculation

The base target set contains RSS/heap targets, GC interval, tool concurrency, LLM stream buffer, SSE queue size, WebSocket connection cap, PTY ticket capacity and TTL, cache TTL, SQLite cache, LLM and DB timeouts, task concurrency, heartbeat/watchdog intervals, FTS batch size, anchor-cache/checkpoint settings, FTS optimize debounce, shell metadata flush, and TODO reminder frequency.

Memory budgets are computed as a percentage of detected total memory:

| Profile | RSS ratio | Heap ratio |
|---|---:|---:|
| Comfortable | 28% | 18% |
| Balanced | 22% | 14% |
| Constrained | 16% | 10% |
| Critical | 9% | 5% |

Targets are not hard operating-system memory limits. The RSS target is used by the GC/monitoring path as a soft threshold. The heap target is a diagnostic/budget target, not an enforced V8/Bun heap cap.

The current source target values include:

| Target | Comfortable | Balanced | Constrained | Critical |
|---|---:|---:|---:|---:|
| GC interval | 60 s | 30 s | 12 s | 5 s |
| Tool concurrency | 16 | 4 | 2 | 1 |
| LLM stream buffer | 400 | 160 | 64 | 32 |
| SSE queue | 2000 | 700 | 400 | 100 |
| WebSocket cap | 2000 | 512 | 400 | 100 |
| PTY ticket capacity | 10000 | 2500 | 1500 | 250 |
| PTY ticket TTL | 300 s | 120 s | 60 s | 30 s |
| Cache TTL | 1800 s | 420 s | 120 s | 60 s |
| SQLite cache | up to 256 MB | 96 MB | 48 MB | 16 MB |
| Concurrent tasks | 8 | 2 | 1 | 1 |
| FTS batch rows | 10000 | 5000 | 2000 | 500 |

SQLite cache is further bounded by storage class: HDD is capped at 64 MB; non-HDD profiles are capped at 192 MB for comfortable and 96 MB otherwise.

When the profile remains unchanged, the service interpolates numeric targets by factor 0.3 to avoid abrupt target changes. A profile transition snaps to the newly computed targets.

### 3.5 Update loop

Source: `packages/db/src/adaptive/service.ts`.

The service initializes from a resource-detection snapshot, then sleeps for 90 seconds between subsequent detection cycles. It computes a new profile and targets, stores them in Effect Refs, updates the I/O governor profile, notifies subscribers, and logs the new targets.

A failed update is logged and the updater is arranged to continue. The service can be disabled by a feature flag. The code uses a fixed 90-second sleep; the package README's description of a “jittered updater” does not match this inspected source.

## 4. I/O governor

Sources: `packages/db/src/io/pressure.ts` and `governor.ts`.

The I/O governor adds a faster pressure signal. Linux PSI is designed to quantify time lost to CPU, memory, and I/O contention [R16]:

1. Linux PSI from `/proc/pressure/io`.
2. Per-device utilization derived from `/proc/diskstats`.
3. Load average as a coarse fallback.

Samples are cached for approximately two seconds. Pressure levels are calm, busy, and saturated. With PSI available, busy begins at 12% “some” pressure or 3% “full” pressure; saturated begins at 40% “some” or 10% “full”. With diskstats, busy begins at 60% utilization and saturated at 90%. Load-average ratios provide a coarser fallback.

The governor uses storage class and lane to determine concurrency. HDD/network/unknown media serialize heavy work to one slot per device. SSD lanes use small per-lane limits. Under saturated pressure, new work can defer and recheck for a bounded period before proceeding. Copy operations can use sequential 1 MiB chunks with pacing.

This is more reactive than the 90-second memory-profile loop because I/O pressure is sampled more frequently. It is still a heuristic controller: the pressure thresholds are policy values and need calibration against measured throughput and latency.

## 5. Direct measurement from this research pass

The detector was executed on the repository host at the time of research.

| Resource | Observed value |
|---|---:|
| Total memory | 7165 MB |
| Available memory | 2514 MB |
| Usable CPU cores | 8 |
| Platform | Linux |
| Storage hint | HDD |
| Selected profile | constrained |

The computed targets were:

| Target | Value |
|---|---:|
| RSS target | 1146 MB |
| Heap target | 717 MB |
| GC interval | 12 s |
| Tool concurrency | 2 |
| LLM stream buffer | 64 |
| SSE queue | 400 |
| WebSocket cap | 400 |
| PTY ticket capacity | 1500 |
| SQLite cache | 48 MB |
| DB query timeout | 5000 ms |
| Maximum concurrent tasks | 1 |
| FTS batch rows | 2000 |

The root device was reported as `/dev/sda5`; `lsblk` reported the parent `sda` as rotational (ROTA=1). The HDD classification was therefore consistent with the host's block-device metadata in this run.

This snapshot is a single observation. It does not establish detector accuracy across Linux distributions, cgroup nesting, macOS, Windows, or container orchestrators.

## 6. Test evidence

The targeted Adaptive Performance suite was run with Bun 1.4.5:

- cgroup resource-limit tests: 4 passed.
- profile/target tests: 4 passed.
- total: **8 passed, 0 failed, 44 assertions**.

Covered behavior includes cgroup ancestor traversal, path traversal rejection, minimum memory budgets, unlimited sentinels, CPU quota parsing, target reduction across profiles, HDD cache bounds, CPU concurrency cap, immediate pressure demotion, and hysteretic recovery.

These tests establish deterministic helper behavior. They do not test the full service lifecycle, live profile transitions under load, whether every consumer resizes, or whether the policy improves p95 latency.

## 7. Findings

### ADAPT-01: Adaptive targets are not equivalent to enforced limits

RSS and heap targets are budgets/diagnostics. They do not prevent the process from exceeding those values. The emergency GC path only runs when host memory is low and process RSS exceeds the target. GC cannot reclaim live objects, external native allocations, GPU memory, or all mapped file pages.

**Recommendation:** Name targets as soft budgets in diagnostics. Add explicit workload shedding and cancellation for noncritical work when pressure remains high.

### ADAPT-02: Profile changes do not resize the tool semaphore

The tool registry creates its semaphore once using `useAdaptiveTargets(({ maxToolConcurrency }) => Semaphore.make(maxToolConcurrency))`. The Effect semaphore is then retained by the registry. The profile updater changes the target Ref, but the existing semaphore's permit count is not reconfigured.

**Impact:** If the registry is created in a comfortable profile and memory later becomes critical, the existing semaphore may continue allowing the original concurrency. If created in critical mode and the machine recovers, it may remain unnecessarily restrictive.

**Recommendation:** Use a dynamically resizable semaphore or a permit scheduler that reads the current limit at acquisition time. Test both downshift and recovery while work is active.

### ADAPT-03: I/O governor semaphores cache their initial limit

The governor recomputes `limitFor()` from the latest adaptive profile, but `semaphoreFor(key, limit)` returns an existing semaphore without updating its `readonly limit`. Lane records also retain the initial limit.

**Impact:** A profile transition updates the policy variable but does not necessarily change the concurrency of an already-created device/lane semaphore. This weakens the adaptive governor precisely when the profile changes after first use.

**Recommendation:** Make semaphore limits mutable with safe permit accounting, or replace the semaphore when idle. Keep diagnostics synchronized with the effective limit, not just the newly calculated target.

### ADAPT-04: Some adaptive resources are snapshots, not live resources

`makeAdaptiveLayer()` reads targets once when constructing a long-lived layer. PTY ticket cache capacity and TTL are therefore initialized from one profile unless the resource is explicitly subscribed to updates. SSE queues are created per connection; existing queues keep their initial size. The database layer is a stronger case because it explicitly subscribes and updates SQLite cache and mmap PRAGMAs. SQLite documents cache_size as a suggested page-cache bound and notes that mmap_size can have active-use/platform caveats [R21, R22]. WebSocket tracking checks the current cap when a new socket is added but does not proactively close already-connected sockets after a downshift.

**Recommendation:** Classify each consumer as startup-fixed, per-operation dynamic, or live-resizable. Expose that classification in diagnostics and test it.

### ADAPT-05: Adaptive sampling is slow relative to short pressure spikes

The memory/profile loop samples every 90 seconds. This is suitable for slow-changing machine capacity, but a short memory spike can occur and resolve before the next profile update. The I/O governor has a separate approximately two-second pressure cache, but that does not replace memory pressure monitoring.

**Recommendation:** Use a lightweight pressure-triggered fast path (for example PSI memory and process RSS sampling) with rate-limited adaptation, while retaining the slower profile loop for stable capacity classification.

### ADAPT-06: CPU, memory, and GPU pressure are not modeled symmetrically

The resource detector uses CPU quota and available CPU parallelism, but does not measure CPU contention/PSI or thermal throttling. It does not use GPU VRAM or accelerator utilization. Memory classification relies on available memory and cgroup limits, not the full memory-pressure signal. The I/O governor does use I/O PSI.

**Recommendation:** Add optional CPU/memory PSI, swap pressure, process CPU utilization, GPU memory/utilization where available, and thermal/power signals. Keep every signal optional and explain its source/quality.

### ADAPT-07: I/O pressure cache is not keyed by device

`sampleIoPressure(deviceMajorMinor)` uses one module-global cached sample for a two-second TTL. PSI is system-wide and can be shared, but the diskstats fallback is device-specific. When PSI is unavailable, a sample for one device can be reused by another device within the cache window.

**Impact:** A busy device can make a different device appear busy, or a calm device can mask pressure on another device.

**Recommendation:** Key cached diskstats pressure by device identity; keep the PSI cache separate because PSI is global.

### ADAPT-08: Documentation and source have drifted

`docs/optimization.md` and package summaries contain historical thresholds and targets that differ from the current source. For example, the source currently uses 4608 MB/60% for comfortable, 3584 MB/50% for balanced, and 768 MB/12% for constrained; the optimization document contains an older 4096 MB/50%, 1024 MB/20%, and 512 MB/10% table. RSS/heap ratios and some queue/concurrency targets also differ.

The documentation labels an older checkpoint explicitly, but readers can still mistake it for current configuration. The README also describes a jittered updater while the inspected source sleeps for a fixed 90 seconds.

**Recommendation:** Generate profile tables from source constants or add tests that compare documentation fixtures to the source. Put a visible version/commit marker beside every configuration table.

### ADAPT-09: Profile thresholds are policy assumptions, not calibrated optima

The current thresholds are hard-coded and tests verify ordering and hysteresis. No benchmark evidence was found proving that these exact boundaries optimize latency or stability across device classes.

**Recommendation:** Tune thresholds using controlled workloads and multi-device data. Optimize for p95 latency, OOM avoidance, throughput, and adaptation cost rather than assuming more free memory alone predicts performance.

### ADAPT-11: Linux root-device parsing can miss NVMe, MMC, and device-mapper layouts

**Severity: Low to Medium. Confidence: Source-level path analysis; not reproduced on the current SATA host.** The root-device parser strips trailing partition digits with a generic regular expression. For a root partition such as `/dev/nvme0n1p2`, this can produce `nvme0n1p` rather than the parent block device `nvme0n1`. For `/dev/mapper/...`, the derived path is not a direct `/sys/block` device path. The rotational flag lookup can therefore fail and return `unknown` even when the underlying storage is SSD or HDD.

**Impact:** The adaptive SQLite-cache cap can use the unknown/non-HDD branch instead of the correct storage-specific policy. The separate I/O storage classifier may have its own behavior, so this finding applies specifically to the adaptive detector's `storageHint` path.

**Recommendation:** Resolve the root mount's major/minor device number and walk `/sys/dev/block/<major>:<minor>` symlinks to the physical block device. Handle device mapper, LVM, encryption, NVMe, and MMC explicitly. Add fixture tests for `/dev/sda5`, `/dev/nvme0n1p2`, `/dev/mmcblk0p2`, and `/dev/mapper/...`.

### ADAPT-10: MacOS available-memory estimate is approximate

The macOS detector estimates available memory from free plus inactive pages. This is a useful heuristic, but memory accounting on macOS includes additional categories such as purgeable/compressed memory. The estimate should be validated against system memory-pressure state rather than assumed to be a universal available-memory truth.

**Recommendation:** Compare the estimate with macOS memory-pressure APIs and benchmark behavior under memory pressure.

## 8. Scientific evaluation design

Compare at least three controller modes:

1. Static high-resource configuration.
2. Static constrained configuration.
3. Adaptive profile plus I/O governor.

Use the same workload sequence for all modes. Vary memory pressure, CPU quota, I/O pressure, and active sessions independently, then combine them.

Measure:
- p50/p95 request and tool latency.
- Throughput and completed tasks.
- RSS, heap, swap, and OOM events.
- CPU/memory/I/O PSI.
- Queue depth and wait time.
- GC pause duration.
- Profile transition delay.
- Overshoot after a pressure event.
- Recovery time and configuration oscillation.
- Effective semaphore/cache limits after each transition.

A good controller should reduce overload duration without creating excessive adaptation overhead or permanently suppressing throughput after recovery.

## 9. Conclusion

DiveeOI's Adaptive Performance is more than a static low-memory preset. It detects cgroup-aware resource constraints, uses asymmetric profile hysteresis, derives resource budgets, adjusts some database settings, and combines memory profiles with an I/O pressure governor.

Its main limitation is enforcement consistency. Some targets are read dynamically, while other long-lived primitives retain the limit from their creation time. The I/O governor also caches semaphores without updating their limits after profile transitions. The result is a controller whose state can change faster than all of its consumers.

**Scientific status:** resource detection and profile helper behavior tested; system-wide adaptive performance benefit not yet established. The highest-value next experiment is to verify live downshift and recovery of every semaphore, queue, and cache under controlled memory and I/O pressure.
