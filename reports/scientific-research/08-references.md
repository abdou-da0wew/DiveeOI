# References and Technical Sources

This bibliography separates peer-reviewed research, standards, official technical documentation, and repository-specific evidence.

## A. Retrieval and language models

**[R1] Chen, J., Xiao, S., Zhang, P., Luo, K., Lian, D., & Liu, Z. (2024).** *BGE M3-Embedding: Multi-Lingual, Multi-Functionality, Multi-Granularity Text Embeddings Through Self-Knowledge Distillation.* arXiv:2402.03216.  
https://arxiv.org/abs/2402.03216  
Relevance: multilingual embeddings, dense/sparse/multi-vector retrieval, long input support, and model architecture.

**[R2] Cormack, G. V., Clarke, C. L. A., & Buettcher, S. (2009).** *Reciprocal rank fusion outperforms condorcet and individual rank learning methods.* SIGIR '09, 758–759. DOI: 10.1145/1571941.1572114.  
https://doi.org/10.1145/1571941.1572114  
Relevance: rank fusion for combining retrieval systems.

**[R3] Es, S., James, J., Espinosa-Anke, L., & Schockaert, S. (2023).** *RAGAS: Automated Evaluation of Retrieval Augmented Generation.* arXiv:2309.15217.  
https://arxiv.org/abs/2309.15217  
Relevance: reference-free RAG evaluation, context relevance, faithfulness, and answer relevance.

**[R4] Saad-Falcon, J., Khattab, O., Potts, C., & Zaharia, M. (2024).** *ARES: An Automated Evaluation Framework for Retrieval-Augmented Generation Systems.* NAACL 2024.  
https://arxiv.org/abs/2311.09476  
Relevance: automated RAG evaluation with human-labelled calibration and prediction-powered inference.

**[R5] BAAI.** *BGE-M3 model card and usage guidance.*  
https://huggingface.co/BAAI/bge-m3  
Relevance: model dimensions, supported languages, sequence length, and hybrid retrieval recommendations.

## B. Speech recognition and synthesis

**[R6] Radford, A., Kim, J. W., Xu, T., Brockman, G., McLeavey, C., & Sutskever, I. (2023).** *Robust Speech Recognition via Large-Scale Weak Supervision.* ICML 2023 / PMLR 202.  
https://proceedings.mlr.press/v202/radford23a.html  
Relevance: Whisper's multilingual weakly supervised training and speech recognition design.

**[R7] Hussein, A., Watanabe, S., & Ali, A. (2021).** *Arabic Speech Recognition by End-to-End, Modular Systems and Human.*  
https://arxiv.org/abs/2101.08454  
Relevance: Arabic dialect ASR benchmarking and comparison with human transcription.

**[R8] SYSTRAN.** *Faster-Whisper: Whisper inference using CTranslate2.*  
https://github.com/SYSTRAN/faster-whisper  
Relevance: inference implementation and benchmark methodology. Its published benchmark numbers are hardware- and version-specific.

**[R9] Alpha Cephei.** *Vosk Offline Speech Recognition API.*  
https://alphacephei.com/vosk/  
Relevance: offline recognition, streaming API, model availability, and vocabulary adaptation.

**[R10] Supertone.** *Supertonic-3 model card.*  
https://huggingface.co/Supertone/supertonic-3  
Relevance: local ONNX speech synthesis, model size, CPU deployment, and supported languages including Arabic.

**[R11] ITU-T.** *Recommendation P.800.1: Mean Opinion Score (MOS) terminology.*  
https://www.itu.int/ITU-T/recommendations/rec.aspx?lang=en&rec=8860  
Relevance: correct interpretation and labelling of speech MOS values.

**[R12] ITU-T.** *Recommendation P.808: Subjective evaluation of speech quality with a crowdsourcing approach.*  
https://www.itu.int/ITU-T/recommendations/rec.aspx?lang=en&rec=14665  
Relevance: design of subjective listening tests.

## C. Adaptive systems and performance control

**[R13] Angelopoulos, K., Papadopoulos, A. V., Silva Souza, V. E., & Mylopoulos, J. (2018).** *Engineering Self-Adaptive Software Systems: From Requirements to Model Predictive Control.* ACM Transactions on Autonomous and Adaptive Systems, 13(1). DOI: 10.1145/3105748.  
https://doi.org/10.1145/3105748  
Relevance: feedback control and model-predictive adaptation in software systems.

**[R14] Pfister, B. J. J., Scheinert, D., Geldenhuys, M. K., & Kao, O. (2024).** *Daedalus: Self-Adaptive Horizontal Autoscaling for Resource Efficiency of Distributed Stream Processing Systems.* ICPE 2024. DOI: 10.1145/3629526.3645042.  
https://doi.org/10.1145/3629526.3645042  
Relevance: monitoring, performance modelling, forecasting, and runtime adaptation.

**[R15] Wang, S., Hoffmann, H., & Lu, S. (2022).** *AgileCtrl: a self-adaptive framework for configuration tuning.* ESEC/FSE 2022. DOI: 10.1145/3540250.3549136.  
https://doi.org/10.1145/3540250.3549136  
Relevance: adaptive control and resilience to model/configuration errors.

**[R16] Linux Kernel Documentation.** *Pressure Stall Information (PSI).*  
https://www.kernel.org/doc/html/latest/accounting/psi.html  
Relevance: CPU, memory, and I/O pressure signals.

**[R17] Linux Kernel Documentation.** *Control Group v2.*  
https://docs.kernel.org/admin-guide/cgroup-v2.html  
Relevance: memory.current, memory.max, cpu.max, and container resource accounting.

## D. Rendering, browser performance, and storage

**[R18] FFmpeg Project.** *FFmpeg documentation.*  
https://www.ffmpeg.org/ffmpeg-all.html  
Relevance: encoder options and speed/quality trade-offs.

**[R19] WebKit.** *Introducing the Rendering Frames Timeline.*  
https://webkit.org/blog/3996/introducing-the-rendering-frames-timeline/  
Relevance: browser rendering stages and the approximate 16.67 ms budget for 60 FPS.

**[R20] W3C Web Platform Incubator Community Group.** *Long Tasks API.*  
https://w3c.github.io/longtasks/  
Relevance: detecting long main-thread tasks that block interaction and rendering.

**[R21] SQLite Project.** *PRAGMA statements supported by SQLite.*  
https://www.sqlite.org/pragma.html  
Relevance: cache_size, mmap_size, and operational caveats.

**[R22] SQLite Project.** *Memory-Mapped I/O.*  
https://www.sqlite.org/mmap.html  
Relevance: mmap limits, per-database behavior, and address-space implications.

## E. Repository-specific primary evidence

These are not external publications. They identify the exact implementation and local evidence inspected.

**[P1] DiveeOI repository, commit `0864839`, branch `feature/tl-coenx-binary`.**  
Relevant paths:
- `packages/coenx-video/src/`
- `packages/coenx-video/scripts/bench-live-physics.ts`
- `packages/learning/src/`
- `packages/voice/src/`
- `packages/server/src/voice/`
- `packages/db/src/adaptive/`
- `packages/db/src/io/`
- `packages/db/test/adaptive/`
- `packages/app/e2e/performance/`
- `docs/optimization.md`
- `docs/architecture.md`

**[P2] Direct measurement log, 2026-12-04.**  
See `raw/03-measurement-log.txt` and `raw/04-verification-log.txt`.

## Citation notes

- Published model benchmarks must be quoted with their hardware, dataset, and version context.
- A model card is a technical source, not necessarily peer-reviewed evidence.
- Repository documentation may contain historical values. The current source at the stated commit takes precedence for implementation facts.
- No external benchmark number in this report is represented as a DiveeOI result.
