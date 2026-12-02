#!/usr/bin/env python3
"""
faster-whisper STT worker: accuracy upgrade over the vosk small models.

Same JSON-line protocol as stt_worker.py:
  in : {"type":"config","model":"small"|"base"|<path>,"device":...,"compute":...}
       {"type":"audio","b64":...,"lang":"en"|"ar"|"auto"}  (16 kHz mono PCM16)
       {"type":"flush"}
       {"type":"reset"}
  out: {"type":"ready","model":...}
       {"type":"loaded","model":...,"load_s":...}
       {"type":"partial","text":...,"lang":...}
       {"type":"final","text":...,"lang":...,"confidence":...}
       {"type":"error","message":...}

faster-whisper is not a streaming recognizer, so the worker buffers utterance
audio and transcribes segments: a final is produced on the client's flush
(600 ms endpointing) or on the worker's own silence split (700 ms). Partials
re-decode the trailing audio at most once per 1.2 s while the user speaks, so
the pill still shows live text. Language is auto-detected per utterance unless
the config forces en/ar - that is what makes mixed Arabic/English sessions
work without the user flipping a switch.
"""
import base64
import json
import os
import sys
import time

SAMPLE_RATE = 16000
FRAME_BYTES = SAMPLE_RATE // 10 * 2          # 100 ms of PCM16 mono
SPEECH_RMS = 260                             # pcm16 RMS threshold (~ -26 dBFS)
SILENCE_SPLIT_MS = 700                       # worker-side endpointing
MAX_SEGMENT_SECONDS = 29                     # whisper's practical cap
PARTIAL_EVERY_S = 1.2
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
        self.buf = bytearray()
        self.saw_speech = False
        self.silence_ms = 0
        self.last_partial_at = 0.0
        self.partial_len = 0

    def load(self):
        if self.model is not None:
            return
        t0 = time.time()
        try:
            from faster_whisper import WhisperModel
        except Exception as e:
            send({"type": "error", "message": f"faster_whisper import failed: {e}"})
            raise SystemExit(1)
        # Model resolution: a local path (VOICE_STT_WHISPER_PATH) or a size tag
        # resolved against the huggingface cache (pre-downloaded at setup).
        path = os.environ.get("VOICE_STT_WHISPER_PATH") or self.model_name
        self.model = WhisperModel(
            path,
            device=self.device or "cpu",
            compute_type=self.compute or "int8",
            cpu_threads=os.cpu_count() or 4,
        )
        send({"type": "loaded", "model": self.model_name, "load_s": round(time.time() - t0, 1)})
        send({"type": "ready", "model": self.model_name})

    def transcribe(self, audio_bytes, forced_lang):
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

    def feed(self, b64, lang):
        self.load()
        data = base64.b64decode(b64)
        self.buf.extend(data)
        rms = rms_pcm16(bytes(data[-FRAME_BYTES:]) if len(data) >= FRAME_BYTES else bytes(data))
        now = time.time()
        if rms > SPEECH_RMS:
            self.saw_speech = True
            self.silence_ms = 0
        elif self.saw_speech:
            self.silence_ms += 100
            if self.silence_ms >= SILENCE_SPLIT_MS:
                self.emit_final(lang)
                return
        if (
            self.saw_speech
            and now - self.last_partial_at > PARTIAL_EVERY_S
            and len(self.buf) > self.partial_len
        ):
            window = bytes(self.buf[-int(PARTIAL_WINDOW_S * SAMPLE_RATE * 2):])
            try:
                text, plang, _ = self.transcribe(window, lang)
            except SystemExit:
                raise
            except Exception as e:
                send({"type": "error", "message": f"partial transcribe failed: {e}"})
                return
            if text:
                self.last_partial_at = now
                self.partial_len = len(self.buf)
                send({"type": "partial", "text": text, "lang": plang})

    def flush(self, lang="auto"):
        self.load()
        if self.saw_speech:
            self.emit_final(lang)

    def emit_final(self, lang):
        if not self.buf:
            return
        max_bytes = MAX_SEGMENT_SECONDS * SAMPLE_RATE * 2
        segment = bytes(self.buf[-max_bytes:])
        self.buf.clear()
        self.saw_speech = False
        self.silence_ms = 0
        self.partial_len = 0
        try:
            text, plang, conf = self.transcribe(segment, lang)
        except SystemExit:
            raise
        except Exception as e:
            send({"type": "error", "message": f"transcribe failed: {e}"})
            return
        if text:
            send({"type": "final", "text": text, "lang": plang, "confidence": round(conf, 2)})

    def reset(self):
        self.buf.clear()
        self.saw_speech = False
        self.silence_ms = 0
        self.partial_len = 0


def main():
    worker = WhisperSTT()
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
            worker.model_name = m.get("model", "small")
            worker.device = m.get("device")
            worker.compute = m.get("compute")
            send({"type": "ready", "model": worker.model_name})
        elif mtype == "audio":
            try:
                worker.feed(m["b64"], m.get("lang", "auto"))
            except SystemExit:
                raise
            except Exception as e:
                send({"type": "error", "message": f"feed failed: {e}"})
        elif mtype == "flush":
            try:
                worker.flush(m.get("lang", "auto"))
            except SystemExit:
                raise
            except Exception as e:
                send({"type": "error", "message": f"flush failed: {e}"})
        elif mtype == "reset":
            worker.reset()


if __name__ == "__main__":
    main()
