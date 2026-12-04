#!/usr/bin/env python3
"""
faster-whisper STT worker: accuracy upgrade over the vosk small models.

Same JSON-line protocol as stt_worker.py:
  in : {"type":"config","model":"small"|"base"|<path>,"partials":bool}
       {"type":"audio","b64":...,"lang":"en"|"ar"|"auto"}  (16 kHz mono PCM16)
       {"type":"flush"}
       {"type":"reset"}
  out: {"type":"ready"|"loaded"|"partial"|"final"|"error"}

Architecture notes (learned the hard way on the 2-core-constrained laptop):
  - faster-whisper is not streaming. The worker buffers utterance audio and
    transcribes segments: a final fires on the client's flush (600 ms
    endpointing) or on the worker's own silence split (700 ms).
  - Decoding runs on a background THREAD (CTranslate2 releases the GIL), so
    the stdin loop never falls behind the audio and queued partial decodes
    can never starve finals. Final jobs run FIFO; partial jobs coalesce (only
    the newest buffered audio is decoded, and only when the feed loop is idle
    relative to the last decode).
  - With partials disabled in the config the worker emits finals only; the
    gateway is expected to feed a vosk worker in parallel for cheap live
    partials (hybrid mode - vosk preview, whisper final).
"""
import base64
import json
import os
import queue
import sys
import threading
import time

SAMPLE_RATE = 16000
FRAME_BYTES = SAMPLE_RATE // 10 * 2          # 100 ms of PCM16 mono
SPEECH_RMS = 260                             # pcm16 RMS threshold (~ -26 dBFS)
SILENCE_SPLIT_MS = 700                       # worker-side endpointing
MAX_SEGMENT_SECONDS = 29                     # whisper's practical cap
PARTIAL_MIN_NEW_MS = 900                     # min new audio before a partial
PARTIAL_WINDOW_S = 6                         # partials decode only the tail


def send(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def rms_pcm16(data: bytes) -> float:
    if not data:
        return 0.0
    try:
        import audioop

        return audioop.rms(data, 2)
    except Exception:
        import array

        a = array.array("h")
        a.frombytes(data[: len(data) - len(data) % 2])
        if not a:
            return 0.0
        acc = 0
        for v in a:
            acc += v * v
        return (acc / len(a)) ** 0.5


class WhisperSTT:
    def __init__(self):
        self.model = None
        self.model_name = "small"
        self.device = None
        self.compute = None
        self.partials = False
        self.buf = bytearray()
        self.saw_speech = False
        self.silence_ms = 0
        self.last_partial_len = 0
        self.lock = threading.Lock()
        self.jobs = queue.Queue()
        self.thread = threading.Thread(target=self._worker_loop, daemon=True)
        self.thread.start()

    # ------------------------------------------------------------ decoder ---
    def load(self):
        if self.model is not None:
            return
        t0 = time.time()
        from faster_whisper import WhisperModel

        # Model resolution: a local path (VOICE_STT_WHISPER_PATH) or a size
        # tag resolved against the huggingface cache (pre-downloaded).
        path = os.environ.get("VOICE_STT_WHISPER_PATH") or self.model_name
        # GPU (optional, per-feature): device "auto" probes CUDA through
        # ctranslate2; DIVEEOI_GPU=off forces CPU. Pascal-era GPUs reject fp16
        # compute types, so int8 is the safe default either way. Any GPU load
        # failure falls back to CPU transparently.
        device = self.device or "auto"
        compute = self.compute or "int8"
        if os.environ.get("DIVEEOI_GPU", "auto").strip().lower() == "off":
            device = "cpu"
        if device == "auto":
            try:
                import ctranslate2
                device = "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
            except Exception:
                device = "cpu"
        try:
            self.model = WhisperModel(
                path,
                device=device,
                compute_type=compute,
                cpu_threads=os.cpu_count() or 4,
            )
        except Exception as error:
            if device == "cpu":
                raise
            print(f"[whisper] GPU load failed ({str(error)[:120]}) — falling back to CPU", flush=True)
            device = "cpu"
            self.model = WhisperModel(
                path,
                device=device,
                compute_type=compute,
                cpu_threads=os.cpu_count() or 4,
            )
        self.device_used = device
        send({"type": "loaded", "model": self.model_name, "load_s": round(time.time() - t0, 1), "device": device})
        send({"type": "ready", "model": self.model_name})

    def _transcribe(self, audio_bytes, forced_lang):
        import numpy as np

        audio = np.frombuffer(bytes(audio_bytes), dtype=np.int16).astype("float32") / 32768.0
        kwargs = dict(
            beam_size=1,
            best_of=1,
            vad_filter=True,
            condition_on_previous_text=False,
            word_timestamps=False,
        )
        if forced_lang in ("en", "ar"):
            kwargs["language"] = forced_lang
        segments, info = self.model.transcribe(audio, **kwargs)
        texts = []
        logprob = []
        for seg in segments:
            if seg.text and seg.text.strip():
                texts.append(seg.text.strip())
                logprob.append(getattr(seg, "avg_logprob", -0.5) or -0.5)
        text = " ".join(texts).strip()
        detected = getattr(info, "language", None)
        if detected in ("en", "ar"):
            lang = detected
        elif forced_lang in ("en", "ar"):
            lang = forced_lang
        else:
            lang = "en"
        conf = 0.0
        if logprob:
            conf = max(0.0, min(1.0, sum(logprob) / len(logprob) + 1.2))
        return text, lang, conf

    # -------------------------------------------------------- job thread ---
    def _worker_loop(self):
        while True:
            kind, payload = self.jobs.get()
            try:
                self.load()
                if kind == "final":
                    text, lang, conf = self._transcribe(payload.data, payload.lang)
                    if text:
                        send({"type": "final", "text": text, "lang": lang, "confidence": round(conf, 2)})
                elif kind == "partial":
                    tail = payload.data[-int(PARTIAL_WINDOW_S * SAMPLE_RATE * 2):]
                    text, lang, _ = self._transcribe(tail, payload.lang)
                    if text:
                        send({"type": "partial", "text": text, "lang": lang})
            except Exception as e:
                send({"type": "error", "message": f"{kind} transcribe failed: {e}"})
            finally:
                self.jobs.task_done()


class Job:
    """Bytes with the forced language attached (kept in one queue)."""

    def __init__(self, data: bytes, lang: str):
        self.data = data
        self.lang = lang

    def __len__(self):
        return len(self.data)

    def __bytes__(self):
        return bytes(self.data)
st = WhisperSTT()


def emit_final(lang):
    with st.lock:
        if not st.buf:
            return
        max_bytes = MAX_SEGMENT_SECONDS * SAMPLE_RATE * 2
        job = Job(bytes(st.buf[-max_bytes:]), lang)
        st.buf.clear()
        st.saw_speech = False
        st.silence_ms = 0
        st.last_partial_len = 0
    st.jobs.put(("final", job))


def maybe_partial(lang):
    if not st.partials:
        return
    with st.lock:
        if len(st.buf) - st.last_partial_len < PARTIAL_MIN_NEW_MS * SAMPLE_RATE // 1000 * 2:
            return
        if not st.saw_speech:
            return
        job = Job(bytes(st.buf), lang)
        st.last_partial_len = len(st.buf)
    # Coalesce: drop pending partial jobs, keep finals.
    drained = []
    try:
        while True:
            item = st.jobs.get_nowait()
            if item[0] == "final":
                drained.append(item)
    except queue.Empty:
        pass
    for item in drained:
        st.jobs.put(item)
    st.jobs.put(("partial", job))


def feed(b64, lang):
    data = base64.b64decode(b64)
    with st.lock:
        st.buf.extend(data)
    rms = rms_pcm16(data[-FRAME_BYTES:] if len(data) >= FRAME_BYTES else data)
    if rms > SPEECH_RMS:
        st.saw_speech = True
        st.silence_ms = 0
    elif st.saw_speech:
        st.silence_ms += 100
        if st.silence_ms >= SILENCE_SPLIT_MS:
            emit_final(lang)
            return
    maybe_partial(lang)


def flush(lang="auto"):
    # A flush is an explicit end-of-utterance: transcribe whatever is
    # buffered even if the RMS gate never fired (quiet speech, synthetic
    # audio). Only skip trivial fragments (< 0.3 s).
    with st.lock:
        enough = len(st.buf) >= SAMPLE_RATE // 3 * 2
    if enough:
        emit_final(lang)
    else:
        with st.lock:
            st.buf.clear()
            st.saw_speech = False
            st.silence_ms = 0


def reset():
    with st.lock:
        st.buf.clear()
        st.saw_speech = False
        st.silence_ms = 0
        st.last_partial_len = 0


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            m = json.loads(line)
        except Exception:
            send({"type": "error", "message": f"bad json: {line[:120]}"})
            continue
        mtype = m.get("type")
        if mtype == "config":
            st.model_name = m.get("model", "small")
            st.device = m.get("device")
            st.compute = m.get("compute")
            st.partials = bool(m.get("partials", False))
            send({"type": "ready", "model": st.model_name})
        elif mtype == "audio":
            try:
                feed(m["b64"], m.get("lang", "auto"))
            except Exception as e:
                send({"type": "error", "message": f"feed failed: {e}"})
        elif mtype == "flush":
            try:
                flush(m.get("lang", "auto"))
            except Exception as e:
                send({"type": "error", "message": f"flush failed: {e}"})
        elif mtype == "reset":
            reset()


if __name__ == "__main__":
    main()
