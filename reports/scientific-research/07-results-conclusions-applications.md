# Results, Conclusions, Applications, and Limitations

## 1. Evidence summary

This section separates repository inspection, measurements from this research pass, historical repository measurements, published research, and proposed experiments.

## 2. Direct measurements from this pass

### 2.1 Adaptive Performance unit tests

Command:

```sh
/home/ababado/.bun/bin/bun test test/adaptive
```

Working directory: `packages/db`.

Result: **8 passed, 0 failed, 44 expect() calls**, across `cgroup.test.ts` and `profiles.test.ts`.

The suite covers cgroup hierarchy traversal, traversal rejection, tightest memory limits, unlimited sentinels, CPU quota parsing, monotonic reduction of resource targets, HDD cache limits, CPU concurrency caps, immediate pressure demotion, and hysteretic recovery.

It does not test live resizing of all already-created resources or prove an improvement in application latency.

### 2.2 Coenx live-physics microbenchmark

Command:

```sh
/home/ababado/.bun/bin/bun scripts/bench-live-physics.ts
```

Working directory: `packages/coenx-video`.

Result:
- 44 bodies.
- Fixed timestep 1/30 s.
- 60 warm-up steps and 900 measured steps per run.
- Five measured samples.
- Median: **0.0629 ms per step**.
- Samples: 0.060, 0.062, 0.063, 0.063, 0.066 ms.
- Reported collision events: 366.

This is a narrow CPU microbenchmark. It does not include scene composition, SVG/Cairo rendering, ImageMagick, FFmpeg, audio, or browser presentation.

### 2.3 Adaptive detector snapshot

The detector reported:

| Field | Value |
|---|---:|
| Total memory | 7165 MB |
| Available memory | 2514 MB |
| CPU cores | 8 |
| Platform | Linux |
| Storage | HDD |
| Profile | constrained |

The computed profile targets included RSS 1146 MB, heap 717 MB, tool concurrency 2, LLM stream buffer 64, SSE queue 400, WebSocket cap 400, SQLite cache 48 MB, and maximum concurrent tasks 1.

The root filesystem was `/dev/sda5`; the parent `sda` was reported rotational by `lsblk`, consistent with the HDD hint.

This is one point-in-time measurement. It should not be generalized to all supported platforms.

## 3. Historical measurements found in repository documentation

`docs/optimization.md` records a 2026-11-27 Coenx physics optimization on a reference low-end machine: 0.0537 ms/step before and 0.0392 ms/step after, a reported 27% reduction, with 366 collision events preserved.

This historical result is kept separate from the current 0.0629 ms/step result because the environment and exact benchmark context are not established as identical. It is not valid to infer regression from the numerical difference alone.

The same document explicitly warns that other performance numbers are structural counts or configured budgets rather than fresh benchmarks.

## 4. Evidence matrix

| Subsystem | What is established | What is not established |
|---|---|---|
| Coenx Video | Composition/rendering architecture exists; live physics benchmark runs | Full export throughput, visual fidelity, frame pacing across scene sizes |
| Targeted Learning | Hybrid FTS5/dense retrieval, RRF, ingestion, model selection and grounding paths exist | Labelled Recall@k/MRR/nDCG, student-model quality benefit, claim-level faithfulness |
| Voice Mode | Streaming/refinement/TTS architecture exists; package tests cover selected logic | Arabic/English WER/CER, TTS MOS, conversational latency, packaged end-to-end completion |
| Adaptive Performance | cgroup-aware detector, four profiles, I/O pressure logic, eight tests | All long-lived limits resizing, adaptive p95 benefit, multi-device optimal thresholds |
| Integrated system | Shared runtime and cross-system resource controls exist | Four-system concurrent stability and quality under constrained resources |

## 5. Conclusions

### Conclusion 1: The four systems address complementary computational problems

Coenx handles structured visual computation and media output. TL handles evidence retrieval and grounding. Voice handles real-time speech input/output. Adaptive Performance attempts to keep their resource usage within the capabilities of the host.

### Conclusion 2: Coenx's physics result is promising but narrowly scoped

The measured physics step time is small relative to a nominal 30-FPS frame budget. It is not a complete frame-time measurement and should not be advertised as proof of 30/60-FPS rendering.

### Conclusion 3: TL's architecture is scientifically plausible but not yet quality-benchmarked

Hybrid lexical/dense retrieval and RRF are well-motivated. The project still needs a labelled multilingual corpus and retrieval/generation metrics. Resource authorization and consistent student/teacher selection are prerequisites for valid results.

### Conclusion 4: Voice must be evaluated as a conversation, not just as ASR and TTS packages

A voice experience depends on partial recognition, final accuracy, endpointing, model inference, streaming, interruption, network/gateway lifecycle, and audio playback. WER and MOS are necessary but not sufficient; end-to-end latency and session isolation are also required.

### Conclusion 5: Adaptive Performance is a real feedback-based resource manager, but not yet a fully dynamic resource controller

It detects capacity and changes targets. Some consumers use the latest values per operation; others create fixed primitives that do not resize. The I/O governor's cached semaphores are a particularly important example. The next improvement should make effective resource limits observable and live-resizable.

### Conclusion 6: Cross-system testing is essential

The highest-risk behavior appears at boundaries: gateway process startup, session isolation, resource authorization, native asset packaging, and runtime limit changes. Package tests alone cannot establish these properties.

## 6. Applications

- Interactive educational simulations with physics and 3D visual explanations.
- Evidence-grounded learning from textbooks and personal documents.
- Arabic/English voice-based tutoring and coding assistance.
- Local-first AI services on devices with limited RAM and CPU.
- Adaptive orchestration of model, rendering, and ingestion workloads.
- Scientific benchmarking of Arabic ASR and retrieval quality.

## 7. Limitations

1. The complete four-system benchmark matrix was not executed.
2. No labelled TL retrieval corpus was available in this pass.
3. No permissioned Arabic/English voice corpus with references was scored.
4. No TTS MOS study was conducted.
5. The Coenx measurement covers only live physics.
6. Adaptive profile tests cover pure helper behavior, not all live consumers.
7. The detector snapshot describes one Linux host at one time.
8. Historical benchmark numbers come from repository documentation and are not directly comparable to current measurements without matching environments.
9. The report does not claim formal peer review or independent replication.

## 8. Final research statement

The evidence supports the claim that DiveeOI contains four substantial systems with credible technical foundations. It does not yet support a broad claim that the combined platform is faster, more accurate, or more reliable than competing systems. That stronger conclusion requires controlled, repeatable, multi-device experiments using the metrics and protocols defined in this package.
