# divee-voice — voice sidecar (Rust)

The DiveeOI voice-mode sidecar, following the same contract as `divee-retrieval`
(one long-lived NDJSON child per server, best-effort client, typed fallback):
**STT** (vosk on-device + any OpenAI-compatible cloud endpoint + mock) and
**TTS** (supertonic-3 via ONNX Runtime, Arabic + English + 31 languages).
Protocol and architecture: `docs/voice-mode/PLAN.md`.

## Build

```bash
export CARGO_HOME=/home/z/my-project/toolchain/cargo   # existing toolchain layout
export RUSTUP_HOME=/home/z/my-project/toolchain/rustup
export PATH="$CARGO_HOME/bin:$PATH"
scripts/fetch-models.sh          # vosk models + libvosk.so + supertonic-3 (~2.2 GB, resumable)
cargo build --release            # links lib/libvosk.so via build.rs
```

Runtime deps: system libonnxruntime (ORT_DYLIB_PATH overrides; no Python package is required). The sidecar discovers common system library paths without scanning Python environments. libvosk.so is vendored in lib/. CUDA execution is selected per ONNX session when the CUDA provider is available; provider/session failures fall back to CPU. Set DIVEEOI_VOICE_GPU_MEMORY_MB to a bounded arena cap (default 256 MiB, clamped to 128–384 MiB); CPU inference uses at most four intra-op threads.

## Run

```bash
./target/release/divee-voice --serve \
  [--models-dir models] [--supertonic-onnx models/supertonic3/onnx] \
  [--supertonic-styles models/supertonic3/voice_styles]
```

NDJSON over stdin/stdout: requests carry `id`+`op`; async events carry
`event`. Full op/event table in `src/main.rs` header docs.

## Provenance / licenses

- supertonic-3 inference vendored from `supertone-inc/supertonic`
  `rust/src/helper.rs` (Apache-2.0), adapted to ort 2.0.0-rc.15
  (`DIVEEOI-PATCH` markers). Model weights: OpenRAIL-M
  (`Supertone/supertonic-3` on HF) — no voice cloning of real people,
  attribution kept here; disclosure note ships in the UI.
- vosk: Apache-2.0 (libvosk.so from the alphacep vosk-api release).
- vosk models: Apache-2.0 (`vosk-model-small-en-us-0.15`,
  `vosk-model-ar-0.22`, `vosk-model-small-ar-tn-0.1-linto` fallback).

## Current integration status — 2026-12-04

Speech recognition and synthesis inference run in this Rust sidecar only. The gateway authenticates browser sockets with the main-server ticket bridge and shared secret, binds each socket to a session/channel, and enforces one active microphone lease. Real local Supertonic TTS through the authenticated render endpoint and Rust/Vosk STT through the authenticated WebSocket microphone-frame path were exercised on 2026-12-07. A full interactive browser → app session → LLM → playback run and formal WER/CER or MOS measurements remain outstanding.
