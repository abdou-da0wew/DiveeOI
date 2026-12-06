# DiveeOI: An Integrated Study of Interactive Media Generation, Evidence-Grounded Learning, Real-Time Voice, and Adaptive Resource Management

# عنوان البحث - Project Title

**English:** A Scientific Evaluation of Coenx Video, Targeted Learning, Voice Mode, and Adaptive Performance in DiveeOI

**العربية:** دراسة علمية لتقييم إنشاء الفيديو التفاعلي، والتعلّم المعتمد على الأدلة، والتفاعل الصوتي الفوري، والإدارة التكيفية للأداء في نظام DiveeOI

**Research type:** Software systems research, experimental systems evaluation, and literature review.

**System under study:** DiveeOI at repository checkpoint `0864839`, branch `feature/tl-coenx-binary`.

## 1. ملخص المشروع - Abstract

DiveeOI is a self-hosted AI development and learning environment that combines several computationally distinct subsystems. This study examines four of them: Coenx Video, which compiles structured compositions into rendered and interactive media; Targeted Learning (TL), which retrieves evidence from user-provided learning material and supplies it to language-model sessions; Voice Mode, which combines streaming speech recognition with speech synthesis; and Adaptive Performance, which adjusts resource budgets in response to detected machine constraints.

The study uses a mixed methodology: source-code inspection, architecture tracing, targeted executable tests, a reproducible microbenchmark, and comparison with published research and technical standards. The investigation confirms that the repository contains a hybrid lexical/dense retrieval pipeline, a Vosk/Faster-Whisper voice design, an SVG/ImageMagick/FFmpeg video path with an optional Rust/Cairo renderer, and a four-profile resource manager with Linux cgroup awareness and a separate I/O pressure governor.

The strongest measured result from this pass is a Coenx live-physics benchmark: 44 bodies, 900 measured simulation steps after warm-up, five measured runs, median 0.0629 ms per step, and 366 collision events. The Adaptive Performance unit suite passed 8 tests with 44 assertions. A live resource-detection snapshot reported 7,165 MB total memory, 2,514 MB available memory, 8 usable CPU cores, HDD storage classification, and the constrained profile. These measurements are local observations, not general performance claims.

The investigation also identifies important limitations. The repository does not yet provide a complete, shared benchmark corpus for retrieval quality, an Arabic speech test corpus with WER reporting, a standardized TTS listening study, or a full end-to-end video quality/throughput benchmark. Several integration findings from the engineering audit remain relevant: book-resource authorization needs enforcement at every tool boundary; Voice requires strict per-connection isolation and packaged gateway verification; and Adaptive Performance has cached concurrency primitives whose limits do not automatically resize when profiles change.

**Conclusion:** DiveeOI has substantial engineering foundations for all four capabilities, but its scientific performance claims should remain provisional until the proposed controlled experiments are completed.

## 2. مشكلة المشروع - Problem

Modern AI applications combine workloads with incompatible resource and quality requirements:

- Video composition requires predictable simulation and rendering time, stable frame pacing, correct output encoding, and bounded memory.
- Retrieval-augmented learning requires relevant evidence, reliable ranking, multilingual support, traceable citations, and safe resource scoping.
- Voice interaction requires low time-to-first-feedback, accurate transcription, natural speech synthesis, interruption handling, and isolation between concurrent sessions.
- Adaptive resource management must protect constrained devices without unnecessarily reducing throughput on capable devices.

The engineering problem is not simply whether each feature works in isolation. It is whether the combined system remains correct, responsive, and resource-bounded under changing workloads and limited hardware.

A second problem is the difference between **configured capability** and **demonstrated outcome**. A renderer can expose an MP4 export command without proving its throughput. A RAG pipeline can return citations without proving that the cited passages support every claim. A voice UI can show a connected state without proving that microphone audio reaches transcription and synthesized audio returns. An adaptive manager can change numeric targets without proving that every already-created resource adopts those targets.

## 3. أهداف المشروع - Objectives

1. Describe the actual architecture and execution path of each subsystem.
2. Identify the scientific principles behind rendering, information retrieval, speech processing, and self-adaptive software.
3. Distinguish source-level implementation facts from externally published research results.
4. Record all reproducible measurements performed during this investigation.
5. Identify missing benchmarks, datasets, controls, and statistical evidence.
6. Evaluate cross-subsystem effects, especially memory pressure, concurrency, native workers, and packaged deployment.
7. Propose controlled experiments with measurable dependent variables and repeatable workloads.
8. Produce a report that can be condensed into a bilingual science-project poster.

## 4. مشكلة البحث - Research Questions

**RQ1:** Does Coenx Video maintain predictable simulation and rendering performance as scene complexity increases?

**RQ2:** Does Targeted Learning retrieve the correct source passages across Arabic, English, and mixed-language queries, and do generated answers remain faithful to those passages?

**RQ3:** What accuracy/latency trade-off does the Voice pipeline achieve for Arabic and English speech, and how does local synthesis affect conversational latency and resource use?

**RQ4:** Does Adaptive Performance detect constrained environments accurately and change the effective limits of long-lived resources quickly enough to improve latency and stability?

**RQ5:** Do the four subsystems remain usable when run concurrently on memory-constrained hardware?

## 5. الفرضية - Hypothesis

**Primary hypothesis:** A modular AI environment that combines hybrid retrieval, streaming speech, structured media rendering, and resource-aware concurrency can provide more reliable interactive behavior on heterogeneous hardware than a design using fixed resource budgets and single-stage processing.

**Subsystem hypotheses:**

- H1 (Coenx): A deterministic fixed-step simulation and staged rendering pipeline can preserve simulation correctness while keeping physics computation within a small fraction of the frame budget for moderate scenes.
- H2 (TL): Combining lexical and dense retrieval with rank fusion will improve evidence recall over either retrieval channel alone, provided the query encoder and authorization scope are consistent.
- H3 (Voice): Streaming partial recognition followed by a higher-quality final transcription can reduce perceived response delay without requiring the partial transcript to be treated as final ground truth.
- H4 (Adaptive): Resource profiles and pressure-aware I/O scheduling can reduce overload on constrained machines, but only if live changes propagate to already-created queues, semaphores, and caches.
- H5 (Integration): Cross-system reliability depends on explicit lifecycle, authorization, and artifact-storage contracts rather than package-level correctness alone.

These are testable hypotheses. They are not all proven by the current evidence.

## 6. المتغيرات - Variables

| Category | Variables |
|---|---|
| Independent variables | Scene complexity, resolution, renderer backend, query language, retrieval method, model choice, speech noise, CPU quota, free memory, storage class, active sessions, profile tier |
| Dependent variables | Frame/simulation time, render duration, output quality, Recall@k, MRR, nDCG, citation faithfulness, WER, CER, time to first partial, finalization latency, TTS first-audio latency, RSS, heap, queue depth, p50/p95 response time |
| Controlled variables | Hardware, OS/kernel, runtime version, model versions, dataset split, random seed, prompt template, audio normalization, render settings, benchmark duration, warm-up policy |
| Confounding factors | Thermal throttling, background services, cache warmth, GPU driver, model download state, disk cache, network jitter, concurrent user activity, power mode |

## 7. المواد والأدوات - Materials and Tools

**Repository materials:** DiveeOI source tree, package tests, architecture documentation, Coenx benchmark script, Adaptive Performance tests, and recorded Voice QA evidence.

**Runtime tools:** Bun 1.4.5, Node.js 22.22.1, Linux resource interfaces, cgroup v1/v2 files, SQLite, Playwright, Chrome tracing, FFmpeg, ImageMagick, Rust/Cargo, Python workers, and ONNX Runtime.

**Scientific metrics:** frame time, p50/p95 latency, throughput, memory peak, CPU utilization, I/O pressure, WER, CER, RTF, MOS, Recall@k, MRR, nDCG, context precision/recall, and answer faithfulness.

**External evidence:** peer-reviewed papers, standards, model cards, kernel documentation, SQLite documentation, and official FFmpeg documentation. See [08-references.md](08-references.md).

## 8. منهجية العمل - Methodology

The research uses five complementary methods:

1. **Static architecture inspection:** trace source files, service boundaries, model loading, tool registration, resource creation, and packaging assumptions.
2. **Unit and integration verification:** run narrow test suites that isolate the subsystem under study.
3. **Direct microbenchmarking:** run the repository's Coenx live-physics benchmark with its built-in warm-up and repeated samples.
4. **Live resource observation:** call the Adaptive Performance detector and calculate the profile and targets for the observed machine.
5. **Literature comparison:** compare implementation choices with published research and accepted evaluation methods.

A controlled benchmark campaign is specified in [06-methodology-and-experiments.md](06-methodology-and-experiments.md). Results are separated from proposed experiments.

## 9. تحليل البيانات - Data Analysis

Use distributions rather than isolated best-case values. Report median, p90, and p95 latency; mean and standard deviation only where appropriate; confidence intervals for quality metrics; and paired comparisons when the same samples are evaluated under multiple configurations.

For retrieval, report Recall@5/10, MRR@10, and nDCG@10. For generated answers, evaluate claim-level faithfulness and answer correctness. For speech, report WER/CER, real-time factor, partial/final latency, and human listening scores. For media, report frame-time distributions, render time per frame, output quality, and peak resource consumption. For adaptive management, report profile transition delay, queue depth, overload duration, and task latency under identical workloads.

No result should be attributed to an optimization unless the baseline and optimized versions use the same hardware, inputs, runtime, and measurement window.

## 10. النتائج - Results

**Directly measured in this pass:**

- Adaptive Performance tests: 8 passed, 0 failed, 44 assertions.
- Voice package tests: 18 passed, 0 failed, 40 assertions.
- Coenx live-physics benchmark: median 0.0629 ms/step across five measured runs, 44 bodies, 900 measured steps, 366 collision events.
- Adaptive detector snapshot: 7,165 MB total memory, 2,514 MB available, 8 usable CPU cores, Linux, HDD classification, constrained profile.
- Computed constrained targets: RSS target 1,146 MB; heap target 717 MB; tool concurrency 2; LLM stream buffer 64; SSE queue 400; WebSocket cap 400; SQLite cache 48 MB; maximum concurrent tasks 1.

**Not measured in this pass:** end-to-end Coenx MP4 render throughput and visual fidelity; TL retrieval quality on a labelled query corpus; Voice WER/CER on representative Arabic and English audio; TTS MOS; and full four-system concurrent load behavior.

## 11. الاستنتاجات - Conclusions

The system contains technically meaningful implementations, but implementation presence is not the same as validated performance. Coenx's physics microbenchmark is promising for its narrow workload. TL has a sound hybrid-retrieval foundation but needs labelled retrieval evaluation and strict resource authorization. Voice uses a sensible streaming/refinement architecture, but its user-visible quality and latency need an Arabic/English test set and complete E2E verification. Adaptive Performance has real resource detection and profile logic, yet several long-lived concurrency primitives are not automatically resized after a profile transition.

The primary conclusion is therefore **engineering capability established; broad scientific performance superiority not yet established**.

## 12. التطبيقات - Applications

- Interactive educational videos and simulations.
- Textbook-grounded tutoring and document question answering.
- Hands-free coding, learning, and accessibility workflows.
- Local-first AI applications on low-memory computers.
- Resource-aware multi-session AI services.
- Educational evaluation of Arabic and English speech technology.

## 13. مصادر البحث - References

The full bibliography is in [08-references.md](08-references.md). Key foundations include BGE-M3, Reciprocal Rank Fusion, RAGAS, ARES, Whisper, Arabic ASR benchmarking, Linux Pressure Stall Information, SQLite PRAGMA documentation, ITU-T speech-quality recommendations, and research on self-adaptive software.
