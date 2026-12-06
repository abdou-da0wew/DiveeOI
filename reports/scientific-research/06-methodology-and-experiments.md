# Experimental Methodology and Reproducible Test Plan

## 1. Purpose

This document converts the architecture review into a scientific test plan. The goal is to determine whether the four DiveeOI subsystems meet measurable quality and performance requirements, not merely whether their code paths execute.

## 2. Experimental principles

### 2.1 Pre-register the question

Before running a benchmark, state:
- Hypothesis.
- Independent variables.
- Dependent variables.
- Controlled variables.
- Workload and dataset.
- Exclusion rules.
- Statistical method.
- Success criteria.

This prevents selecting only the most favorable run after seeing the results.

### 2.2 Separate warm and cold behavior

Measure cold-start model loading, first request, warmed steady state, and recovery after idle separately. A warm model benchmark cannot represent startup experience.

### 2.3 Control hardware and environment

Record:
- CPU model, physical/logical cores, frequency governor, thermal state.
- RAM capacity and swap.
- GPU model, VRAM, driver, execution provider.
- Storage model and rotational status.
- OS, kernel, runtime, package commit.
- Power mode and background process load.
- Model hashes and artifact paths.
- Network latency where cloud services are used.

Use the same machine for paired comparisons. Do not compare measurements from different machines as though they were a regression test.

### 2.4 Repetitions and uncertainty

For latency measurements, collect at least 30 independent measured repetitions per configuration where the operation is short. For expensive end-to-end runs, use at least 10 runs and report the limitation. Report median, p90, p95, range, and bootstrap confidence intervals where useful.

For retrieval and speech quality, the independent unit should be the query or recording, not the individual token. Use paired tests on the same query/audio samples. Report confidence intervals and effect sizes. If many configurations are compared, correct for multiple comparisons or preselect primary comparisons.

### 2.5 Avoid metric substitution

- CPU time is not wall-clock latency.
- Physics step time is not frame time.
- Export completion is not visual fidelity.
- Retrieval recall is not answer faithfulness.
- ASR partial latency is not final transcription latency.
- MOS is not an automatic model similarity score.
- A resource target is not a hard memory limit.
- Unit-test pass count is not a production reliability score.

## 3. Coenx Video experiment

### 3.1 Workload matrix

Create deterministic scenes with increasing complexity:

| Scene | Dynamic bodies | Static bodies | Additional complexity |
|---|---:|---:|---|
| C1 | 10 | 4 | Basic shapes |
| C2 | 40 | 4 | Collision-heavy |
| C3 | 100 | 8 | Collision-heavy |
| C4 | 250 | 12 | Text and image assets |
| C5 | 500 | 20 | 3D projection, masks, transitions |

Add independent scene families for:
- Arabic and Latin text shaping.
- Many unique fonts.
- Large image assets.
- Reused image assets.
- SVG filters and masks.
- 3D mesh projection and lighting.
- Audio/video synchronization.

### 3.2 Independent variables

Renderer backend, resolution (720p/1080p/1440p), frame rate (30/60), scene complexity, asset reuse, font complexity, FFmpeg codec/preset, and warm/cold asset cache.

### 3.3 Dependent variables

- Compile time.
- Simulation ms/step.
- Scene generation ms/frame.
- Rasterization ms/frame.
- Encoding seconds per output second.
- Total export duration.
- p50/p95 interactive frame time.
- Missed frame ratio.
- Peak RSS and GPU memory.
- Output file size and bitrate.
- PSNR/SSIM against golden reference frames.
- Deterministic final-state and collision-event equality.

### 3.4 Procedure

1. Fix the random seed and serialize the exact composition.
2. Validate composition once; record validator output.
3. Warm up the runtime and renderer.
4. Measure compile, simulation, rasterization, and encoding independently.
5. Run at least 10 measured repetitions per configuration.
6. Decode the exported file and verify duration, frame count, dimensions, and audio sync.
7. Compare golden frames and inspect Arabic text, transitions, masks, and filters.
8. Repeat in the packaged runtime.
9. Publish raw timings and exact command lines.

## 4. Targeted Learning experiment

### 4.1 Dataset

Create a corpus of 300–1,000 labelled queries drawn from a controlled textbook collection. Stratify across Arabic MSA, Egyptian Arabic, English, and code-switching. Include exact-term, paraphrase, definition, multi-hop, formula, numeric, section lookup, and unanswerable questions.

Each query should include:
- Query text and normalized forms.
- Relevant passage IDs.
- Graded relevance labels.
- Required evidence spans.
- Expected answer facts.
- Answerability label.
- Session-attached book scope.

Use separate train/development/test partitions. Keep test queries hidden during threshold tuning.

### 4.2 Retrieval ablation

Evaluate:
1. FTS5/BM25 only.
2. Dense teacher only.
3. Dense student only.
4. Hybrid RRF.
5. Hybrid RRF plus reranking, if enabled.
6. Each of the above with and without parent expansion.

### 4.3 Metrics

| Metric | Meaning |
|---|---|
| Recall@5 / Recall@10 | Relevant evidence found in top-k |
| MRR@10 | Rank of first relevant result |
| nDCG@10 | Quality of graded ranking |
| Context precision | Relevance density in retrieved context |
| Context recall | Coverage of required evidence |
| Faithfulness | Claims supported by retrieved context |
| Citation precision | Cited sources actually support claims |
| Answer correctness | Human-judged correctness against references |
| Abstention accuracy | Correct refusal on unanswerable questions |
| p50/p95 latency | User-visible retrieval and total answer time |
| Peak RSS / model load | Resource cost |

### 4.4 Procedure

1. Freeze corpus, chunking settings, normalization, and model hashes.
2. Annotate relevant passages with two reviewers for a subset; resolve disagreements.
3. Run every retrieval ablation against the same query set.
4. Record raw ranked results, scores, and latency.
5. Evaluate answer generation using a fixed model, prompt, temperature, and token budget.
6. Score with automated metrics and blinded human review.
7. Run authorization tests where a session requests a book not attached to it.
8. Compare student/teacher quality and cost using paired queries.

## 5. Voice Mode experiment

### 5.1 Audio corpus

Use 200–400 utterances for an initial study and a larger public or permissioned corpus for later validation. Include:
- Egyptian Arabic.
- MSA.
- English.
- Arabic-English code-switching.
- Technical terms and code identifiers.
- Short and long utterances.
- Quiet and noisy conditions.
- Near and far microphone distances.

Every clip must have a reviewed transcript. Publish the normalizer and scoring rules.

### 5.2 Recognition configurations

Compare Vosk-only, Faster-Whisper-only, and the hybrid pipeline. If multiple model sizes or quantization modes are supported, test them as separate configurations.

### 5.3 Metrics

WER, CER, real-time factor, first-partial latency, finalization latency, endpointing delay, p50/p95, peak RSS, CPU/GPU utilization, model load time, and failure rate.

### 5.4 TTS experiment

Use a balanced Arabic/English text set with short, medium, and long sentences. Measure time to first audio, total synthesis time, RTF, chunk gap, underrun count, audio duration, and peak memory. Conduct a blinded MOS-style listening study with a documented question and scale.

### 5.5 Concurrency and safety

Run at least two simultaneous sessions. Assert that each session receives only its own transcript, state, and audio. Test invalid/expired/replayed tickets, gateway direct access, disconnect cleanup, interruption, reconnect, worker crash, and packaged startup.

## 6. Adaptive Performance experiment

### 6.1 Controller configurations

Compare:
- Static comfortable settings.
- Static constrained settings.
- Current adaptive profiles.
- Adaptive profiles with live-resizable semaphore/queue implementations.
- Adaptive profiles plus CPU/memory PSI if implemented in a future branch.

### 6.2 Resource stress matrix

| Dimension | Conditions |
|---|---|
| Free memory | 60%, 30%, 12%, 5% |
| CPU quota | 4, 2, 1, 0.5 cores |
| I/O | Calm, busy, saturated |
| Storage | SSD, HDD, network/unknown |
| Sessions | 1, 2, 5, 10 |
| Workload mix | LLM stream, TL ingest, Coenx render, Voice inference |

### 6.3 Metrics

p50/p95 request latency, throughput, RSS, heap, swap, PSI CPU/memory/I/O, queue depth, semaphore wait, GC pause, task completion, OOM events, profile transition delay, overshoot, recovery time, and oscillation count.

### 6.4 Critical tests

- Start in comfortable profile, then induce memory pressure. Verify all effective limits decrease.
- Start in critical profile, then release memory. Verify limits recover gradually.
- Create long-lived tool, PTY, SSE, and I/O resources before the transition; verify whether they resize.
- Test HDD and SSD lanes with PSI available and unavailable.
- Verify device-specific diskstats pressure is not reused across devices.
- Verify the measured profile and effective runtime limits agree.

## 7. Integrated four-system experiment

Run the following workload concurrently:
- A Coenx interactive scene and MP4 export.
- TL ingestion plus a fixed stream of labelled queries.
- Voice recognition and synthesis on a fixed audio/text workload.
- Background filesystem operations governed by the I/O governor.

Run once with adaptive management disabled, once with the current adaptive system, and once with corrected live resizing. Keep model artifacts local and warmed for steady-state tests; separately measure cold startup.

Measure user-visible p95 latency, peak RSS, swap, PSI, CPU/GPU use, queue wait, failed jobs, output correctness, and cross-session isolation. This is the experiment that can determine whether the subsystems coexist well rather than merely pass individual package tests.

## 8. Statistical analysis

Use paired comparisons on identical inputs. Report median differences and 95% bootstrap confidence intervals. For two-condition paired latency comparisons, a Wilcoxon signed-rank test is suitable when distribution assumptions are not met. For more than two configurations, use an appropriate repeated-measures test and corrected post-hoc comparisons.

Report effect size, not only p-values. A statistically significant 1% improvement may be operationally irrelevant, while a reduction in p95 stalls or OOM events may be important even if the sample is small.

## 9. Reproducibility package

Every experiment should publish:
- Commit hash.
- Hardware and OS description.
- Runtime and dependency versions.
- Model names, versions, hashes, and quantization.
- Dataset version and licensing.
- Exact command line.
- Environment variables.
- Raw CSV/JSON samples.
- Analysis script.
- Exclusion rules.
- Known limitations.

The raw measurement files in this research package are an initial record, not a replacement for a full experiment archive.
