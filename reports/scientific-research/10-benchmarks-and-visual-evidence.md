# Benchmark Suite and Visual Evidence | مجموعة القياسات والأدلة المرئية

## 1. The benchmark suite

`benchmarks/` (added 5 December 2026) turns the experiment plan of chapter 06
into runnable scripts. Every script imports the real repository modules or
drives the real running services — no re-implementations, no mocks:

| Script | Exercises | Evidence class |
|---|---|---|
| `bench-physics.ts` | `LivePhysicsWorld` scenes C1/C2/C3 + native Rust sidecar, protocol of `bench-live-physics.ts` | Measured |
| `bench-adaptive.ts` | `detectSystemResources` ×5, `computeTargets()` for all four profiles ×200 | Measured + computed |
| `bench-voice.ts` | `StreamingChunker`, `correctTranscript`, live gateway TTS via `POST /voice/say` + WebSocket frames | Measured |
| `bench-learning.ts` | `hnswDecision` gate sweep (p95 × corpus size × 200 ms target) | Computed |
| `record-env.sh` | CPU/RAM/storage/thermal/load/versions/commit snapshot | Measured |

Run everything with `bash benchmarks/run-all.sh` from the repository root
(~2–3 minutes). Results land as JSON files in `benchmarks/results/`; graphs are
rendered from those JSON files by `benchmarks/make_graphs.py` (pure Pillow —
no matplotlib dependency) into the `graphs/` directory (PNG files). The exact console transcripts
of the runs are kept in `benchmarks/logs/`.

Restoring the voice gateway for the TTS benchmark required two environment
repairs, recorded for reproducibility: `ORT_DYLIB_PATH` pointed at the
onnxruntime 1.32.0 shared library in `packages/voice/.venv`, and a
compatibility symlink `packages/learning/native/voice/models/supertonic3 →
packages/voice/models/supertonic` for the relocated model directory. No
application source files were modified.

## 2. Real application screenshots (app flows)

All captures below are genuine screenshots of this repository's UI on this
machine — nothing is mocked. Files live in `benchmarks/screenshots/`
(provenance in `manifest.json`).

### Voice-mode flow (QA campaign, 2026-12-01)

Captured during the scripted voice E2E pass against the running gateway —
the same flow whose state machine the benchmark drives:

![Voice mode: session view before enabling voice](benchmarks/screenshots/real-voice-0-session-view.png)

![Voice mode pill: off state](benchmarks/screenshots/real-voice-1-voice-off.png)

![Voice mode pill: listening state with the voice pill active](benchmarks/screenshots/real-voice-2-listening.png)

![Voice mode: prompt typed from a recognized transcript](benchmarks/screenshots/real-voice-3-prompt-typed.png)

![Voice mode: session after the voice turn completed](benchmarks/screenshots/real-voice-4-session-final.png)

### Mobile UI flow (QA campaign, 2026-11-28)

![Mobile app: home screen](benchmarks/screenshots/real-mobile-1-home.png)

![Mobile app: remote sessions list](benchmarks/screenshots/real-mobile-2-remote-sessions.png)

![Mobile app: add-host dialog](benchmarks/screenshots/real-mobile-3-add-host.png)

![Mobile app: memory features panel](benchmarks/screenshots/real-mobile-4-memory-features.png)

### Coenx rendered output

![Coenx Video: frame 100 of a real render pass](benchmarks/screenshots/real-coenx-render-frame100.png)

### Fresh captures (5 December 2026)

Captured live by `benchmarks/probe-app-screens.ts` (Playwright/Chromium)
against the dev server started for this pass. The workspace surfaces require
sign-in, so the fresh set documents the real authentication entry screens;
the authenticated flows above come from the QA campaigns:

![DiveeOI web: live sign-in page captured from the running dev server](benchmarks/screenshots/fresh-0-landing.png)

![DiveeOI web: account creation screen](benchmarks/screenshots/fresh-1-register.png)

## 3. What this evidence does and does not establish

The screenshots establish that these UI states, dialogs, and flows exist and
render in this repository, and that the voice pill transitions (off →
listening → transcript → final) execute end-to-end on this machine. They do
not establish transcription accuracy, rendering throughput, or production
reliability — those belong to the deferred controlled campaigns in chapter
06. The benchmark numbers in chapter 09 carry their own evidence classes and
limits.
