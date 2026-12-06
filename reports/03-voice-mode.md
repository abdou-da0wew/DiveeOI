# Voice Mode: Architecture, Security, Reliability, and Integration Findings

## 1. Assessment

Voice Mode has a capable local-first design: Vosk live partial transcription, Faster-Whisper final refinement, Arabic/English recognition, local Supertonic-3 TTS, sentence chunking/streaming, interruption, and draft-oriented input. The primary defect is that the gateway does not preserve expected multi-session isolation. Other gaps include a packaged startup failure, weaker direct gateway authentication, and UI settings that are not propagated to runtime.

## 2. Inspected source and evidence

- `packages/voice/src/server.ts`
- `packages/server/src/voice/bridge.ts`
- `packages/server/src/server/routes/instance/httpapi/handlers/voice.ts`
- `packages/app/src/components/prompt-input/voice.ts`
- `packages/app/src/components/settings-v2/voice.tsx`
- `packages/app/src/pages/session/voice-speak-bridge.tsx`
- `packages/learning/native/voice/src/main.rs`, `stt.rs`, `tts.rs`
- `packages/server/src/voice/bridge.test.ts`
- Python STT/TTS workers and `docs/voice-mode/PLAN.md`

QA evidence: `qa/evidence-2026-12-01/voice-shots/e2e-result.json` and `qa/evidence-2026-12-01/EVIDENCE-NOTES-2026-12-01.md`.

## 3. Architecture

Recognition combines Vosk for low-latency partials with Faster-Whisper for final refinement. The system supports Arabic and English. The native voice sidecar exists, but Faster-Whisper still starts through a Python worker in the inspected path; native sidecar availability does not make the entire STT pipeline Python-independent.

Synthesis uses local Supertonic-3. Sentence chunking enables incremental audio delivery. The client supports draft-first recognition, manual Hear, and controls for language, live draft, autocorrection, auto-speak, speed, GPU preference, and STT engine. The server exposes a main HTTP/WebSocket bridge with one-time tickets and a separate voice gateway process.

## 4. Findings

### VOI-01: Global session state and broadcast delivery cross client boundaries

**Severity: Critical. Confidence: Confirmed source behavior.** `packages/voice/src/server.ts` holds process-global values such as `sessionMode` and configuration, and uses `sendToAll()` for transcript, state, and TTS audio. One connection can change shared mode while another is active; a transcript or audio response can be delivered to unrelated connected clients.

**Impact:** Potential cross-session disclosure of recognized speech and generated audio, incorrect UI state, and cross-client interference. This is the highest-priority Voice issue.

**Fix:** Move mutable state into a per-connection/session context. Route transcripts, state, and audio only to the owning authenticated connection. Shared rooms, if desired, must be explicit and membership-authorized, never an implicit global broadcast.

**Tests:** Connect clients A and B with different sessions. Send transcript/state/TTS from A and assert B receives no frames. Change A's mode and assert B remains unchanged. Repeat with concurrent requests and reconnect/disconnect.

### VOI-02: Gateway WebSocket upgrade does not enforce the main server ticket boundary

**Severity: High. Confidence: Confirmed source asymmetry; exploitability depends on reachability.** The main server `/voice/ws` route validates one-time tickets, but the gateway's own WebSocket upgrade endpoint does not apply equivalent ticket validation. If the gateway port is directly reachable, the main server ticket check can be bypassed.

**Impact:** A gateway bound to a public or LAN-reachable interface may accept unauthorized connections.

**Fix:** Bind the gateway to loopback/private IPC where possible. If direct access is required, validate a short-lived signed credential at the gateway itself. Do not assume the main server is the only network path.

### VOI-03: `/voice/say` permits missing token when bridge token is unset

**Severity: High. Confidence: Confirmed conditional behavior.** The route does not require a token when `VOICE_BRIDGE_TOKEN` is unset.

**Impact:** If reachable in a deployment that omitted the variable, unauthenticated callers may trigger TTS work and consume CPU/GPU resources.

**Fix:** Make authentication mandatory. Fail startup if the gateway is exposed beyond loopback without a secret. Validate secrets safely and never log them.

### VOI-04: One-time tickets are not clearly bound to session identity

**Severity: High. Confidence: Source-level validation gap requiring end-to-end confirmation.** The ticket flow does not clearly bind the ticket to a server-validated user, instance, and session identity. `/voice/listen` accepts a supplied session ID without an evident ownership check in the inspected path.

**Impact:** A valid ticket may not prove authorization for the session identifier supplied by the caller. Surrounding middleware may mitigate this, but it must be verified.

**Fix:** Bind ticket claims to user, instance, session, expiry, and gateway audience. Validate ownership before issuance and again at gateway. Consume tickets atomically and once.

### VOI-05: Packaged DiveeOI binary cannot start the Voice gateway

**Severity: High. Confidence: Confirmed source behavior and consistent with QA.** `packages/server/src/voice/bridge.ts` refuses to spawn the gateway unless `process.execPath` includes `bun`. In a compiled DiveeOI binary, that path points to the DiveeOI executable, not a Bun executable.

**Impact:** Voice can work in development but fail in the packaged application. Dec 1 QA shows the UI entering connecting state while the WebSocket never completes, with `VoiceGatewayUnavailable`.

**Fix:** Define an explicit runtime resolver. Ship the gateway as a sibling executable or embedded resource with a documented extraction/start contract, or resolve a known Bun runtime path. Do not infer runtime availability from the executable filename.

### VOI-06: Autocorrection setting is hardcoded in the client protocol

**Severity: Medium. Confidence: Confirmed integration mismatch.** The client sends `autoCorrect: true` rather than the selected UI setting.

**Impact:** The UI can indicate autocorrection is disabled while the pipeline still applies it.

**Fix:** Include the setting in typed client configuration and test both true and false through to the worker.

### VOI-07: TTS speed is not transmitted

**Severity: Medium. Confidence: Confirmed integration mismatch.** The UI exposes speed, but `ttsSpeed` is not sent by `createVoiceClient` in the inspected flow.

**Impact:** The control may have no effect on generated speech.

**Fix:** Add speed to the typed TTS request, validate the supported range server-side, and test distinct values.

### VOI-08: Voice selection/configuration is not fully wired

**Severity: Medium. Confidence: Confirmed partial integration gap.** Voice selection is not consistently represented across UI, client protocol, bridge, and synthesis worker.

**Impact:** The selected voice may not match the actual synthesized voice; UI state is not a reliable indication of runtime configuration.

**Fix:** Define one shared schema, validate it at each boundary, and return effective runtime configuration to the client.

### VOI-09: Faster-Whisper still depends on Python

**Severity: Medium. Confidence: Confirmed architecture dependency.** The final refinement path uses a Python worker despite the native voice sidecar.

**Impact:** Packaged installations may have native/Vosk capability but fail final refinement due to missing Python environment or model assets.

**Fix:** Package the Python worker and dependencies, expose a clear degraded mode, or migrate final refinement to the intended native runtime. Document the true dependency graph.

### VOI-10: Auto-speak depends on an active voice client

**Severity: Medium. Confidence: Confirmed integration constraint.** Auto-speak is coupled to an active voice client; enabling the setting without an active client does not establish a destination for generated audio.

**Impact:** The setting may appear enabled without audible output outside the expected voice-session lifecycle.

**Fix:** Define whether auto-speak is session-scoped or global, reflect active state in UI, and handle the no-client case explicitly.

## 5. Test and QA evidence

- Dec 1 E2E: login and session creation succeeded; microphone UI rendered; voice UI entered connecting; WebSocket did not complete; `VoiceGatewayUnavailable` was recorded. Full microphone → STT → LLM → TTS was **not verified**.
- `packages/voice` Bun tests: **18 passed, 0 failed**, 40 expect calls. Coverage primarily exercised autocorrection and `StreamingChunker`.
- Rust voice cargo tests were not verified; a prior attempt timed out.

Unit tests around text chunking do not validate transport isolation, authentication, or packaged startup.

## 6. Recommended order and release criteria

1. Per-connection state and unicast delivery.
2. Gateway loopback binding/mandatory auth and session-bound tickets.
3. Packaged gateway runtime resolution and startup health check.
4. Typed settings propagation for autocorrect, speed, voice, engine, and language.
5. Explicit Python worker packaging or degraded-mode behavior.

Release requires two-client isolation, rejection of unauthenticated direct gateway access, one-time session-bound tickets, successful packaged gateway startup, settings that match effective runtime configuration, and E2E coverage of capture, partial/final transcript, response, streamed TTS, interruption, reconnect, and cleanup.
