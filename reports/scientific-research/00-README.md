# DiveeOI Scientific Research Package

**Research subject:** Coenx Video, Targeted Learning, Voice Mode, and Adaptive Performance  
**Project:** DiveeOI  
**Repository checkpoint:** `feature/tl-coenx-binary`, commit `0864839`  
**Research date:** 2026-12-04

## Package map

| File | Purpose |
|---|---|
| `01-scientific-project.md` | Poster-aligned research paper: title, abstract, problem, hypothesis, objectives, variables, materials, methodology, analysis, results, conclusions, applications |
| `02-coenx-video.md` | Video composition, rendering, interactive runtime, physics, and performance science |
| `03-targeted-learning.md` | Hybrid retrieval, embeddings, ranking, grounding, and evaluation science |
| `04-voice-mode.md` | Streaming ASR, Arabic recognition, TTS, conversational latency, and quality evaluation |
| `05-adaptive-performance.md` | Resource profiles, cgroups, feedback control, I/O pressure, and adaptation audit |
| `06-methodology-and-experiments.md` | Reproducible experimental design and proposed test matrix |
| `07-results-conclusions-applications.md` | Evidence-separated findings, limitations, conclusions, and use cases |
| `08-references.md` | Bibliography with DOI and source URLs |
| `09-data-graphs.md` | Measured and computed data tables for the poster graphs |
| `poster-summary.md` | Condensed bilingual poster-ready content |
| `raw/01-repository-inventory.txt` | Repository checkpoint and source inventory |
| `raw/02-literature-notes.txt` | Literature notes and relevance to this project |
| `raw/03-measurement-log.txt` | Direct measurements made during this research pass |
| `raw/04-verification-log.txt` | Test outcomes and what they do and do not establish |
| `raw/research-sources.bib` | BibTeX references |
| `build_pdf.py` | Rebuilds the combined PDF from the Markdown chapters |
| `DiveeOI-Scientific-Research.pdf` | Combined research document |

## Scientific integrity rules

This package separates four evidence classes:

1. **Repository fact:** directly observed in source code, configuration, tests, or documentation at the stated commit.
2. **Measured result:** produced by a command or benchmark during this research pass, with workload and limitations recorded.
3. **Published evidence:** a result or method reported by an external paper, standard, or official technical source.
4. **Hypothesis / proposed experiment:** a claim that still needs a controlled experiment. It is not presented as a measured result.

A passing unit test proves only the behavior covered by that test. It does not prove user-perceived quality, security, production throughput, or scientific superiority.

## How to rebuild the PDF

From this directory:

```sh
python3 build_pdf.py
```

The script uses ReportLab and reads the Markdown chapters in numeric order. It does not modify the source Markdown.

## Scope limitations

This is a deep technical and literature-based research report, not a formal peer-reviewed experimental paper. The current investigation did not run a complete, controlled, multi-device benchmark campaign. It therefore reports the measurements actually available and defines a reproducible experiment plan for the missing evidence.
