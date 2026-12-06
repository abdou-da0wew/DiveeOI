# Science Project Poster Content | محتوى ملصق المشروع

## Project Title | عنوان البحث

**A Scientific Evaluation of Coenx Video, Targeted Learning, Voice Mode, and Adaptive Performance in DiveeOI**

**دراسة علمية لتقييم إنشاء الفيديو التفاعلي، والتعلّم المعتمد على الأدلة، والتفاعل الصوتي الفوري، والإدارة التكيفية للأداء في نظام DiveeOI**

## 1. Abstract | ملخص المشروع

DiveeOI combines four major capabilities: structured video creation, textbook-grounded retrieval, real-time speech interaction, and adaptive resource management. This research examines their architectures, scientific foundations, measured behavior, and evaluation gaps through source inspection, targeted tests, a physics microbenchmark, resource detection, and published literature.

## 2. Problem | مشكلة المشروع

The system must remain accurate and responsive while rendering media, retrieving learning evidence, processing speech, and managing limited CPU/RAM/storage. Existing unit tests do not by themselves prove end-to-end quality or performance.

## 3. Objectives | أهداف المشروع

- Explain the four subsystem architectures.
- Compare implementation choices with published research.
- Measure reproducible performance indicators.
- Identify correctness, security, and integration risks.
- Define experiments for retrieval quality, speech quality, rendering performance, and adaptive control.

## 4. Graphs | الرسوم البيانية

**Measured Coenx physics benchmark:** 44 bodies, 900 measured steps, 5 samples, median 0.0629 ms/step.

**Adaptive snapshot:** 7165 MB total memory, 2514 MB available, 8 usable CPU cores, constrained profile.

**Adaptive tests:** 8 passed, 44 assertions.

These are local measurements, not general device-independent claims.

## 5. Results | النتائج

- Coenx live-physics microbenchmark executed successfully.
- Adaptive profile and cgroup helper tests passed.
- The detector selected the constrained profile on the observed Linux host.
- TL has a hybrid lexical/dense retrieval design but lacks a labelled benchmark result in the inspected evidence.
- Voice has streaming ASR and local TTS components, but a complete packaged E2E and WER/MOS evaluation remain unverified.
- Some Adaptive Performance consumers retain startup-time semaphore/cache limits after a profile change.

## 6. Conclusions | الاستنتاجات

The architecture is technically substantial, but full scientific performance superiority is not yet proven. The next work should focus on controlled, repeatable experiments and fixing live resource resizing, session isolation, retrieval authorization, and packaged runtime contracts.

## 7. Applications | التطبيقات

Interactive educational simulations; evidence-grounded tutoring; Arabic/English voice interfaces; local-first AI on constrained computers; resource-aware multi-session AI services.

## 8. Hypothesis | الفرضية

A modular system that combines hybrid retrieval, streaming speech, structured media rendering, and resource-aware scheduling can improve reliability on heterogeneous hardware, provided that runtime limits and security boundaries are correctly enforced.

## 9. Variables | المتغيرات

Independent: scene complexity, retrieval method, language, audio noise, CPU quota, available memory, storage type, concurrent sessions.

Dependent: render/frame time, retrieval recall, ranking quality, WER/CER, speech latency, TTS quality, RSS, queue depth, p95 response time.

## 10. Materials and Tools | المواد والأدوات

DiveeOI source repository, Bun, Rust, SQLite, FTS5, BGE-M3, Vosk, Faster-Whisper, Supertonic-3, FFmpeg, ImageMagick, Cairo, Playwright, Linux cgroups, PSI, and published research.

## 11. Methodology | منهجية العمل

Inspect source and architecture; run isolated tests; measure the Coenx physics workload; sample adaptive resources; compare designs with research literature; define controlled experiments using fixed datasets, hardware, seeds, and repeated measurements.

## 12. Data Analysis | تحليل البيانات

Report median and p95 latency, throughput, memory, WER/CER, RTF, MOS, Recall@k, MRR, nDCG, faithfulness, and confidence intervals. Keep measurements separate from hypotheses.

## 13. References | مصادر البحث

See [08-references.md](08-references.md) for the full bibliography and DOI/source links.
