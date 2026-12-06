# Data Analysis and Graphs | تحليل البيانات والرسوم البيانية

This chapter reports the measurements produced by the reproducible benchmark
suite in `benchmarks/` (added 5 December 2026) alongside the earlier research
measurements. Every number below states its evidence class.

## 1. Benchmark environment (measured)

Recorded by `benchmarks/record-env.sh` at 2026-12-05T01:39+0200, commit `0864839`, branch `feature/tl-coenx-binary`:

| Property | Value |
|---|---|
| Host | ababado-meo-wew, Ubuntu 26.04.1 LTS, kernel 7.0.0-44-generic |
| CPU | Intel Core i5-10210U @ 1.60 GHz (8 logical cores) |
| Memory | 7165 MB total, 3415 MB available, 16108 MB swap |
| Storage | /dev/sda5 ext4 (rotational HDD per `findmnt`/`lsblk` ROTA check) |
| Thermal | 64 °C at record time; load average 2.64 / 4.60 / 3.99 |
| Runtimes | Bun 1.4.5, Node v22.22.1, Python 3.14.4, ReportLab 5.1.0 |

All laptop benchmarks in this chapter ran on this single machine, so paired
comparisons are same-machine comparisons (methodology §2.3).

## 2. Coenx physics — measured (this laptop)

Workload per scene: fixed dt = 1/30 s, 60 warm-up steps, 900 timed steps per
run, 5 measured runs after one JIT warm-up run (protocol of
`bench-live-physics.ts`). Scenes follow the C1/C2/C3 rows of the complexity
matrix in §3.1. The native Rust sidecar number is wall time per step
including process spawn and JSON transport of all 901 frames.

| Scene | Bodies (dyn+static) | JS median ms/step | JS runs (ms) | Collisions | Native wall ms/step |
|---|---|---:|---|---:|---:|
| C1 | 10 + 4 | **0.0074** | 0.025, 0.010, 0.006, 0.006, 0.007 | 62 | 0.0278 |
| C2 | 40 + 4 | **0.0585** | 0.061, 0.061, 0.058, 0.058, 0.057 | 467 | 0.0756 |
| C3 | 100 + 8 | **0.3071** | 0.298, 0.308, 0.299, 0.307, 0.307 | 2535 | 0.1958 |

![Coenx physics: JS engine vs native Rust sidecar across scene complexity C1-C3](graphs/physics-step-time.png)

The JS engine scales ~5.3× from C2 to C3 (44 → 108 bodies, superlinear body
count) while staying two orders of magnitude inside the 33.3 ms frame budget.
The native sidecar becomes faster than JS at C3 (0.196 vs 0.307 ms/step)
even while paying spawn + serialization per call — measured on the same
machine, same workload. These are step times only, not frame or export times.

## 3. Adaptive Performance — measured + computed (this laptop)

Live detector snapshot (5 detections, 0.9–1.3 ms each): 7165 MB total,
3415 MB available, 8 cores, HDD → profile **constrained**. Targets below are
computed by `computeTargets()` for every profile from the same snapshot
(computed class, soft budgets — not OS-enforced caps):

| Profile | RSS MB | Heap MB | Tool conc. | LLM buffer | SQLite MB | GC interval |
|---|---:|---:|---:|---:|---:|---:|
| Comfortable | 2006 | 1290 | 8 | 400 | 64 | 60000 ms |
| Balanced | 1576 | 1003 | 4 | 160 | 64 | 30000 ms |
| Constrained | 1146 | 717 | 2 | 64 | 48 | 12000 ms |
| Critical | 645 | 358 | 1 | 32 | 16 | 5000 ms |

![Adaptive budgets per profile: memory targets and concurrency/cache budgets](graphs/adaptive-budgets.png)

Monotonicity holds across profiles for every column. Tool concurrency is
capped by detected CPU capacity (comfortable's configured 16 → 8 on this
host), and the HDD cap pins comfortable/balanced SQLite cache at 64 MB.
`computeTargets()` costs < 1 ms per call (median of 200 runs per profile).

## 4. Voice Mode — measured (this laptop, real code + live gateway)

StreamingChunker on a streamed 115-word EN+AR teacher transcript (3
iterations, 345 pushes): push p50 **0.002–0.003 ms**, p95 **0.009–0.017 ms**,
24 chunks emitted, ~10⁶ chars/s throughput. `correctTranscript` on 6
ASR-noisy EN/AR strings × 50 reps (300 calls): p50 **0.80–1.14 ms**, p95
**1.77–4.91 ms**, 0.5 corrections per call.

Live TTS end-to-end against the running gateway (native supertonic-3, 44.1
kHz PCM over WebSocket; run 1 includes model cold-load):

| Run | Lang | Synthesis wall | First audio ms | Audio produced | PCM bytes | Frames |
|---|---|---:|---:|---:|---:|---:|
| 1 (cold) | EN | 2124 ms | 2121 | **6.17 s** | 543 756 | 67 |
| 2 (warm) | EN | 1175 ms | 1174 | **5.49 s** | 484 599 | 56 |
| 3 | AR | 1826 ms | 1821 | **9.35 s** | 824 937 | 67 |

![Voice Mode: chunker, autocorrect and live TTS synthesis measurements](graphs/voice-tts.png)

Median synthesis wall 1826 ms for 6.2 s of audio — roughly **3.4× faster
than realtime** on this CPU. The measured section is mechanics and synthesis
latency only; ASR WER/CER and TTS MOS remain deferred (§4 of the
methodology).

## 5. Targeted Learning — computed policy + external measured sample

The repo's own HNSW gate (`eval/gates.ts`, swept over p95 × corpus size,
target 200 ms) keeps **brute-force retrieval** up to 100 000 chunks whenever
measured p95 stays within target; below 5 000 chunks it additionally demands
measurement on the finished real corpus before any switch
(`bench-learning-gates.json`, computed class).

Real measured ingest + query sample from the 2026-11-28 Colab campaign
(**external measured evidence: different machine and commit — Colab CPU VM,
bun 1.3.14, `a1c8ce2`; never pooled with laptop numbers**):

| Phase | Wall time |
|---|---:|
| Fetch (Frankenstein, 426 692 chars) | 3.3 s |
| Parse | 3.3 s |
| Chunk (12 735 chunks / 2 984 sections) | 6.0 s |
| Embedding model init | 7.8 s |
| Embed (384-dim, 9.91 chunks/s) | 1292.9 s |
| Store + retrieval | 1607.0 s |

| Query (kind) | Latency |
|---|---:|
| "how does victor create the creature" (dense) | 494 ms |
| "what happens when the creature learns to read" (dense) | 305 ms |
| "the effects of isolation and loneliness…" (dense) | 280 ms |
| Out-of-book question (gate refusal path) | 204 ms |
| "Frankenstein" (BM25/FTS) | **4 ms** |

![Targeted Learning: Colab ingest pipeline and query latencies, gate policy](graphs/learning-retrieval.png)

## 6. Interpretation

Three evidence classes appear in these graphs: **measured on this laptop**
(physics, adaptive detection, voice), **computed from repository logic**
(adaptive targets, learning gate policy), and **measured externally**
(Colab learning ingest). The graphs still do not demonstrate user-visible
quality of the complete application; the controlled campaigns defined in
06-methodology (multi-scene render matrix, 300–1000-query retrieval set,
WER/CER speech corpus, RSS-follows-profile monitoring) remain the next step.
