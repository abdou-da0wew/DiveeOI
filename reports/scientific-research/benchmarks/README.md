# DiveeOI Scientific Benchmark Suite

Reproducible benchmarks for the four subsystems studied in
`reports/scientific-research/`. Everything here runs against **real repository
code** (imports the same modules the app uses) or the **real running services**
(voice gateway on 127.0.0.1:4747). No application source files are modified.

## Run

From anywhere:

```sh
bash reports/scientific-research/benchmarks/run-all.sh
```

Individual benchmarks (from repo root, with bun):

```sh
bun reports/scientific-research/benchmarks/bench-physics.ts
bun reports/scientific-research/benchmarks/bench-adaptive.ts
bun reports/scientific-research/benchmarks/bench-voice.ts
bun reports/scientific-research/benchmarks/bench-learning.ts
bash reports/scientific-research/benchmarks/record-env.sh
```

Graphs from the results:

```sh
python3 reports/scientific-research/benchmarks/make_graphs.py   # writes ../graphs/*.png
```

## Files

| File | What it measures | Evidence class |
|---|---|---|
| `bench-physics.ts` | Live 2D physics step time, JS engine scenes C1 (10 dyn), C2 (40 dyn), C3 (100 dyn) + native Rust sidecar wall time incl. spawn/JSON. Protocol from `bench-live-physics.ts`: dt 1/30 s, 60 warm-up steps, 900 measured steps × 5 runs after one JIT warm-up run. | Measured |
| `bench-adaptive.ts` | Live detector snapshot + latency (5 runs), computed targets for all four profiles from the same snapshot, `computeTargets()` CPU cost (median of 200). | Measured + Computed |
| `bench-voice.ts` | `StreamingChunker` push latency/throughput on a real EN+AR streamed transcript; `correctTranscript` on ASR-typical noisy strings; live TTS E2E vs the running gateway: POST `/voice/say` → WS `teacher-chunk`/`tts-ready`/audio-cache events → WAV fetch, synthesis wall time and realtime factor (native supertonic3). | Measured |
| `bench-learning.ts` | The repo's real HNSW gate decision (`eval/gates.ts`) swept over p95 latency × corpus size — the actual policy boundary in code. Full retrieval-quality campaign stays deferred per §4 of the methodology. | Computed |
| `record-env.sh` | CPU/RAM/storage-rotational/thermal/load/versions/commit snapshot per methodology §2.3. | Measured |
| `results/colab-bench-learning.json` | Copy of `qa/campaign-2026-11-28/evidence/bench-learning.json` — real measured RAG ingest + queries (Frankenstein, 12,735 chunks) **from a different machine and commit** (Colab CPU VM, bun 1.3.14, `a1c8ce2`). Kept as a separate evidence class; never mixed with laptop numbers. | Measured (external) |

## Evidence-class rules (same as the report)

1. **Measured** — produced here by a command on this machine, workload recorded.
2. **Computed** — calculated from repository configuration/logic, not observed consumption.
3. **External measured** — real measurements from a different machine/commit; labeled and never pooled.
4. **Hypothesis / deferred** — claimed nowhere; see `06-methodology-and-experiments.md`.

## Notes

- Physics step time is **not** frame time (§2.5); the native sidecar number
  includes process spawn + JSON transport of every frame, which is the honest
  end-to-end cost of the current sidecar design.
- The TTS E2E numbers include gateway dispatch, synthesis, and cache write;
  they are loopback measurements on the same host, not network latency.
- `bench-voice.ts` degrades gracefully: if the gateway is down, TTS runs are
  recorded as errors and the microbenchmarks still produce data.
