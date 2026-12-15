# @diveeoi/voice

The Voice Mode gateway and worker orchestration package. It provides the browser-facing WebSocket gateway, native speech worker lifecycle, session bridge messages, sentence chunking, transcript correction, and a standalone browser demo. The main application bridge lives in packages/server/src/voice/; the native Rust sidecar lives in packages/learning/native/voice/.

## Runtime architecture

- **Local STT:** Vosk/Kaldi runs in the Rust sidecar. It emits streaming partials and final transcripts; local audio never enters a Python runtime.
- **Cloud STT:** optional OpenAI-compatible transcription endpoint, called from the Rust sidecar. Audio leaves the device only when Cloud is selected.
- **TTS:** Supertonic-3 ONNX runs in the Rust sidecar. CUDA is used when the installed ONNX Runtime exposes a working CUDA execution provider; otherwise synthesis falls back to CPU.
- **Resource bounds:** TTS uses 1–4 intra-op threads (gateway default: 2). CUDA sessions use a per-session arena cap of 256 MiB by default, configurable with DIVEEOI_VOICE_GPU_MEMORY_MB and clamped to 128–384 MiB.
- **No Python speech runtime:** the Python Vosk, Whisper, cloud-STT, and Supertonic worker scripts were removed. The gateway cannot spawn them or fall back to them. A source scan of the Voice gateway, native sidecar and server bridge found no Python STT/TTS subprocess path.
- **App bridge:** the main server forwards assistant text deltas to the gateway and routes recognized student transcripts to the active session.
- **Session isolation:** the main server issues one-time tickets. The gateway validates its shared bridge token, binds sockets to a session/channel, permits only one active microphone lease, and routes transcripts/audio only to the owning channel. The gateway binds to loopback by default.
- **Interaction:** draft-first input, manual Hear, language/engine settings, interruption handling, and explicit session-rejection UI states are implemented in the app/gateway path.

### Internal narration rendering

The gateway exposes POST /voice/render-audio for the authenticated main-server bridge only. The model cannot select a gateway URL. The endpoint limits the raw JSON body to 16 KiB, narration text to 4,000 characters, active render jobs to two, synthesis time to 60 seconds, and PCM output to 16 MiB. It returns a WAV response and cancels the pending job when the request aborts. The server bridge independently validates the WAV content type, header, and total response size.

coenx_video_make_audio uses this endpoint and asks for edit permission before writing to renders/. A generated WAV is not overwritten by default; overwrite: true must be explicit. coenx_video_pack similarly asks for external-directory/edit permission and refuses to replace an existing .coenx4 file unless overwrite: true is supplied.

When the main server manages the child gateway, it generates and passes a bridge token to that child. When using VOICE_GATEWAY_URL for an externally managed gateway, set the same non-empty VOICE_BRIDGE_TOKEN in both the main server and gateway environments. Do not expose the gateway directly to an untrusted network.

## Build and run

From the repository root:

    CARGO_BUILD_JOBS=1 cargo build --release --manifest-path packages/learning/native/voice/Cargo.toml --locked
    bun --cwd packages/voice test
    bun --cwd packages/voice run dev

The gateway requires the Rust sidecar at packages/learning/native/voice/target/release/divee-voice and an ONNX Runtime shared library. On Linux x64, packages/learning/native/voice/scripts/fetch-models.sh installs the CPU runtime (Microsoft.ML.OnnxRuntime 1.32.0), its provider-shared library, libvosk, and the model assets into the voice data directory. The Rust sidecar discovers ONNX Runtime in DIVEEOI_VOICE_LIB_DIR and LD_LIBRARY_PATH, or through an explicit ORT_DYLIB_PATH. A CUDA-enabled ONNX Runtime plus its CUDA/cuDNN dependencies is required for GPU inference; a CPU-only runtime is supported and falls back to CPU automatically. No Python package or worker is required for speech inference.

## Verification — 2026-12-07

- Voice package typecheck passes; the package suite passes 37 tests.
- Standalone packaged gateway compiled and started from the staged voice-data layout; /healthz returned ok and an unauthenticated render request returned 401.
- Voice unit suite: **37 tests** across render coordination, access control/channel leases, autocorrection, and streaming chunking.
- Server bridge test: **1 test / 16 assertions**, including authenticated audio-render forwarding.
- Rust native Supertonic: **3.236 seconds** of 44.1 kHz audio generated in **495 ms** (RTF 0.153), 35 audio chunks, using CPU ONNX Runtime.
- Authenticated gateway route: health returned 200; missing bridge token returned 401; authenticated POST /voice/render-audio returned 200 and a valid mono 44.1 kHz PCM16 WAV (358,662 bytes, 4.066 seconds).
- Rust Vosk round-trip: generated PCM was resampled to 16 kHz with ffmpeg, passed into the Rust sidecar, and produced a final English transcript without runtime errors. This was a pipeline smoke test, not an accuracy benchmark.
- WebSocket session integration: binary microphone PCM produced stt-partial, stt-final, and session-student. A bridge-authenticated /voice/say request then delivered 38 TTS chunks and tts-done on that same session socket.
- The installed ONNX Runtime on the target laptop is CPU-only. The rebuilt sidecar logged CUDA execution provider unavailable and successfully used CPU fallback. CUDA selection is implemented but GPU execution has not been tested on a CUDA-enabled ORT installation.
- Coenx container suite: **7 tests / 21 assertions**. Server Read tool suite: **39 tests / 88 assertions**. Session-scoped book-access helper suite: **3 tests**.

## Remaining verification

A real authenticated browser microphone → STT → LLM → audible TTS turn is not yet verified. The local app server was not running, no local LLM provider credentials were configured, and the connected browser had no DiveeOI app tab. The WebSocket and main-server event-bus bridge were exercised/traced, but the LLM turn itself was not fabricated or replaced with a mock and called a real end-to-end success.

No WER/CER corpus, MOS study, real microphone hardware test, or controlled first-audio latency benchmark has been run. The system-generated PCM smoke tests verify protocol/inference connectivity, not recognition quality or human-perceived audio quality.
