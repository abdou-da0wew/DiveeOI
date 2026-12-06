# Voice Mode: Speech Recognition, Conversational Latency, Speech Synthesis, and Evaluation

## 1. Abstract

DiveeOI Voice Mode combines streaming speech recognition, final transcription refinement, text processing, and local text-to-speech. The inspected architecture uses Vosk for low-latency partial recognition, Faster-Whisper for final refinement, and Supertonic-3 for local synthesis. It supports Arabic and English, sentence chunking, draft-first input, manual Hear, interruption/barge-in behavior, and configurable speech preferences.

The scientific challenge is to evaluate both accuracy and interaction timing. Word Error Rate (WER) alone does not capture the time until a user sees a partial transcript. Conversely, a fast partial transcript is not useful if its final correction is inaccurate. TTS quality also needs both objective timing measurements and human listening evaluation. The current repository tests do not establish end-to-end WER, MOS, or full microphone-to-speech latency.

## 2. Speech recognition pipeline

### 2.1 Streaming recognition

Vosk provides an offline streaming recognition interface [R9]. Streaming systems can emit provisional hypotheses before an utterance is complete. This improves perceived responsiveness, but partial text is provisional: later audio can change token boundaries, punctuation, or recognized words.

The client should distinguish:
- Partial hypothesis: early, provisional feedback.
- Final transcript: stable recognition output after endpointing or finalization.
- Corrected transcript: optional text normalization/autocorrection.
- User-approved draft: text that the user can inspect before sending.

DiveeOI's draft-first design is important because speech recognition errors should not silently become irreversible user messages.

### 2.2 Final refinement with Whisper

Whisper is a multilingual encoder-decoder speech model trained using large-scale weak supervision. The original research reports training with 680,000 hours of multilingual and multitask audio supervision [R6]. Faster-Whisper is a CTranslate2 reimplementation that aims to improve inference speed and memory efficiency relative to the original implementation [R8].

In a hybrid architecture, the streaming engine and final engine have different jobs:

- Vosk aims to minimize time to first partial.
- Faster-Whisper aims to improve final transcript quality.
- The UI must reconcile the provisional transcript with the final result without duplicating or losing user edits.

A correct hybrid evaluation must compare final WER against Vosk-only and Faster-Whisper-only baselines, while separately measuring partial latency and compute cost. It should not claim that using two models automatically improves accuracy: integration errors, normalization mismatch, chunk overlap, and endpointing can make the combined result worse.

### 2.3 Arabic and dialects

Arabic ASR is not a single uniform task. Modern Standard Arabic and regional dialects differ in vocabulary, morphology, pronunciation, and code-switching patterns. Egyptian colloquial speech may differ substantially from MSA text. Normalization choices also affect WER.

A 2021 study comparing end-to-end, modular, and human Arabic recognition reported different WER values across the MGB-2, MGB-3, and MGB-5 benchmarks, and found a remaining gap between machine and human transcription [R7]. The key lesson is that WER must be reported by dataset and dialect rather than generalized from one Arabic sample.

For DiveeOI, the minimum useful test categories are:
- Egyptian Arabic.
- Modern Standard Arabic.
- English.
- Arabic-English code-switching.
- Technical vocabulary and code identifiers.
- Quiet, noisy, distant-microphone, and reverberant recordings.

Use both WER and Character Error Rate (CER). WER is sensitive to tokenization and normalization; CER can expose spelling and character-level errors that word-level scoring obscures.

## 3. Speech recognition metrics

### Word Error Rate

[
WER = rac{S + D + I}{N}
]

where (S) is substitutions, (D) deletions, (I) insertions, and (N) the number of reference words.

### Character Error Rate

[
CER = rac{S_c + D_c + I_c}{N_c}
]

The character-level equivalent is useful for Arabic morphology and orthographic variation, but still depends on a documented normalizer.

### Real-Time Factor

[
RTF = rac{	ext{processing time}}{	ext{audio duration}}
]

RTF below 1 means processing completes faster than the duration of the input audio under that test condition. It does not directly measure conversational latency because streaming chunking, buffering, network transfer, and endpointing contribute additional delay.

### Latency metrics

Record:
- Audio capture start to first partial.
- Last speech frame to final transcript.
- Final transcript to LLM first token.
- LLM first token to first TTS audio chunk.
- End-to-end first audible response.
- Barge-in detection to audio stop.
- p50/p90/p95 for every latency stage.

Use monotonic clocks and include queueing delay. Averages alone hide slow tail behavior.

## 4. Text-to-speech

### 4.1 Supertonic-3

The inspected voice design uses local Supertonic-3 TTS. The public model card describes an approximately 99-million-parameter ONNX asset set, CPU-capable local inference, and multilingual support including Arabic and English [R10].

Local synthesis can reduce network dependency and data exposure, but it does not guarantee low latency on every CPU. Model load time, ONNX execution provider, audio duration, sample rate, chunk size, and CPU contention all matter.

### 4.2 Sentence chunking and streaming

Sentence-level chunking can begin playback before the entire response is synthesized. Smaller chunks reduce first-audio latency but may increase call overhead, prosody discontinuities, and boundary artifacts. Larger chunks can improve continuity but delay the first audible output.

A controlled test should vary chunk size while holding text, voice, sample rate, and runtime constant. Record first-audio latency, total synthesis time, RTF, inter-chunk gap, audio underruns, and subjective naturalness.

### 4.3 Human quality evaluation

Mean Opinion Score (MOS) is a subjective listening-quality scale. ITU-T P.800.1 clarifies that a MOS value must identify whether it refers to listening, talking, or conversational quality and whether it comes from subjective testing, objective prediction, or network planning [R11].

ITU-T P.808 describes a crowdsourcing approach for subjective speech-quality evaluation [R12]. A valid TTS evaluation should use blinded, randomized samples, consistent playback levels, balanced utterances, and enough listeners to estimate uncertainty. Report the exact MOS question and scale. Do not label an automatic similarity score as MOS.

## 5. Voice architecture in DiveeOI

The inspected source surface includes:
- `packages/voice/src/server.ts`
- `packages/voice/src/chunker.ts`
- `packages/voice/src/autocorrect.ts`
- `packages/voice/src/native.ts`
- `packages/server/src/voice/bridge.ts`
- `packages/server/src/server/routes/instance/httpapi/handlers/voice.ts`
- UI voice input, settings, and session speech bridge components.
- Native Rust voice code and Python worker paths.

The design includes one-time WebSocket tickets at the main server boundary, a separate gateway process, streaming transcription, TTS streaming, and client controls for language, live draft, autocorrection, auto-speak, speed, GPU preference, and STT engine.

## 6. Findings

### VOICE-SCI-01: Session isolation is a correctness and privacy requirement

The prior source audit found process-global session/configuration state and a broadcast helper used for transcript, state, and TTS audio. This allows one client to affect shared mode and potentially receive another client's speech/audio.

The scientific implication is that single-client tests are insufficient. Voice must be evaluated with concurrent clients and explicit per-session ownership. Cross-client leakage invalidates both privacy and measured correctness.

### VOICE-SCI-02: Packaged startup is part of the pipeline

The bridge checks whether `process.execPath` contains `bun` before spawning the gateway. A compiled DiveeOI binary does not satisfy that assumption. Recorded Dec 1 QA reached a connecting UI state but the WebSocket did not complete, with `VoiceGatewayUnavailable`.

A local inference model is not truly available to users if the packaged application cannot start its gateway or locate its workers and model files.

### VOICE-SCI-03: UI settings must be measured at the worker boundary

The audit found autocorrection hardcoded true in the client protocol and TTS speed omitted from the client request. Voice selection was not fully propagated through all layers.

A setting is functionally implemented only when the selected value reaches the worker and changes observable output. UI state alone is not evidence.

### VOICE-SCI-04: Python remains a deployment dependency

Faster-Whisper final refinement uses a Python worker in the inspected path. The presence of native Rust code does not prove that the complete STT pipeline is independent of Python. Packaging and degraded-mode behavior must be documented and tested.

### VOICE-SCI-05: Current tests do not establish speech quality

The recorded `packages/voice` Bun suite passed 18 tests, with coverage primarily around autocorrection and `StreamingChunker`. This does not measure ASR WER/CER, TTS MOS, audio latency, speaker consistency, or concurrent session isolation.

The Dec 1 E2E evidence did not verify the full microphone → STT → LLM → TTS path. Rust voice cargo tests were not verified in the earlier audit.

## 7. Proposed Voice experiment

1. Prepare 200–400 utterances split by language, dialect, length, and acoustic condition.
2. Obtain human-reviewed reference transcripts with a published Arabic normalizer.
3. Run Vosk-only, Faster-Whisper-only, and hybrid modes on identical audio.
4. Measure WER/CER, partial latency, finalization latency, RTF, peak RSS, CPU/GPU usage, and model load time.
5. Generate a balanced TTS corpus of short, medium, and long responses in Arabic and English.
6. Measure time to first audio, total synthesis time, RTF, inter-chunk gap, and underruns.
7. Conduct blinded listening tests following ITU-T P.800/P.808 principles.
8. Run two or more simultaneous sessions and assert transcript/audio isolation.
9. Repeat in development and packaged runtime.
10. Test interruption, reconnect, missing model, worker crash, and CPU-only fallback.

## 8. Conclusion

The Voice design uses a sensible division between low-latency partial recognition and final transcript refinement, with local multilingual TTS. The research literature supports evaluating accuracy, latency, and human-perceived quality separately. The current evidence does not yet demonstrate the complete experience on real Arabic/English speech or in packaged mode.

**Scientific status:** architecture identified; ASR quality, TTS quality, conversational latency, and complete packaged E2E remain unverified.
