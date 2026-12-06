#!/usr/bin/env python3
"""Generate the scientific report graphs from real benchmark results.

Reads reports/scientific-research/benchmarks/results/*.json and writes
PNG charts into reports/scientific-research/graphs/.

Pure-Pillow renderer (matplotlib has no CPython 3.14 wheel on this host yet).
Run: python3 reports/scientific-research/benchmarks/make_graphs.py
"""
from __future__ import annotations

import json
import math
import os
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
RESULTS = HERE / "results"
GRAPHS = HERE.parent / "graphs"
GRAPHS.mkdir(parents=True, exist_ok=True)

FD = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FM = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

INK = (32, 42, 53)
GRID = (222, 228, 235)
AXIS = (110, 125, 140)
BLUE = (36, 82, 122)
TEAL = (23, 120, 110)
AMBER = (196, 128, 22)
RED = (170, 60, 50)
GREEN = (70, 140, 70)
PURPLE = (110, 80, 150)
BG = (252, 253, 255)


def F(size, bold=False, mono=False):
    return ImageFont.truetype(FB if bold else (FM if mono else FD), size)


def new_canvas(w=1180, h=680, bg=BG):
    img = Image.new("RGB", (w, h), bg)
    return img, ImageDraw.Draw(img)


def title(d, img_w, text, sub=None):
    d.text((36, 26), text, font=F(24, bold=True), fill=INK)
    if sub:
        d.text((36, 60), sub, font=F(14), fill=(90, 105, 120))


def axes_frame(d, x0, y0, x1, y1, xlabel="", ylabel=""):
    d.line([(x0, y0), (x0, y1)], fill=AXIS, width=2)
    d.line([(x0, y1), (x1, y1)], fill=AXIS, width=2)
    if xlabel:
        d.text(((x0 + x1) / 2, y1 + 12), xlabel, font=F(14), fill=INK, anchor="mm")
    if ylabel:
        d.text((x0 - 10, y0 - 18), ylabel, font=F(13), fill=INK, anchor="lm")


def y_grid(d, x0, x1, y0, y1, ymax, ticks=5, fmt=lambda v: f"{v:g}"):
    for i in range(ticks + 1):
        v = ymax * i / ticks
        y = y1 - (y1 - y0) * i / ticks
        d.line([(x0, y), (x1, y)], fill=GRID, width=1)
        d.text((x0 - 8, y), fmt(v), font=F(12), fill=(90, 105, 120), anchor="rm")


def load(name):
    p = RESULTS / name
    return json.load(open(p)) if p.exists() else None


def save(img, name):
    out = GRAPHS / name
    img.save(out)
    print("wrote", out)


# ---------------------------------------------------------------- physics --
def graph_physics():
    data = load("bench-physics.json")
    if not data:
        return
    js = data.get("js", [])
    native = {n.get("scene"): n for n in data.get("native", []) if n.get("median_wall_ms_per_step")}
    W, H = 1180, 640
    img, d = new_canvas(W, H)
    title(d, W, "Coenx physics — simulation step time by scene complexity",
          f"JS engine + native Rust sidecar · dt=1/30 s · {data.get('measured_steps_per_run')} timed steps/run · {data.get('runs')} runs · median of runs · {data.get('date','')[:19]}")
    scenes = [s["scene"] for s in js]
    x0, y1 = 150, H - 110
    y0 = 130
    vals = [s["median_ms_per_step"] for s in js] + [native[s].get("median_wall_ms_per_step", 0) for s in scenes if s in native]
    vmax = max(vals) * 1.25 if vals else 1
    bw = 120
    gap = 40
    group_w = bw * (2 if scenes[0] in native else 1) + 30
    x = x0 + 40
    y_grid(d, x0, W - 60, y0, y1, vmax, fmt=lambda v: f"{v:.3g}")
    axes_frame(d, x0, y0, W - 60, y1, xlabel="scene (dynamic + static bodies)", ylabel="ms / step")
    for s in js:
        label = f"{s['scene']}  ({s['dynamic']}+{s['bodies']-s['dynamic']})"
        d.text((x + group_w / 2, y1 + 30), label, font=F(13, bold=True), fill=INK, anchor="mm")
        if s["scene"] in native:
            nv = native[s["scene"]]
            h1 = (y1 - y0) * min(s["median_ms_per_step"] / vmax, 1)
            d.rectangle([x, y1 - h1, x + bw, y1], fill=BLUE)
            d.text((x + bw / 2, y1 - h1 - 12), f"{s['median_ms_per_step']:.4f}", font=F(13, bold=True), fill=BLUE, anchor="mm")
            for k, samp in enumerate(s["samples"]):
                yy = y1 - (y1 - y0) * min(samp / vmax, 1)
                d.ellipse([x + 12 + k * 20 - 3, yy - 3, x + 12 + k * 20 + 3, yy + 3], fill=(10, 30, 50))
            h2 = (y1 - y0) * min(nv["median_wall_ms_per_step"] / vmax, 1)
            d.rectangle([x + bw + 12, y1 - h2, x + bw + 12 + bw, y1], fill=TEAL)
            d.text((x + bw + 12 + bw / 2, y1 - h2 - 12), f"{nv['median_wall_ms_per_step']:.4f}", font=F(13, bold=True), fill=TEAL, anchor="mm")
            for k, samp in enumerate(nv["samples"]):
                yy = y1 - (y1 - y0) * min(samp / vmax, 1)
                d.ellipse([x + bw + 24 + k * 20 - 3, yy - 3, x + bw + 24 + k * 20 + 3, yy + 3], fill=(10, 80, 72))
        else:
            h1 = (y1 - y0) * min(s["median_ms_per_step"] / vmax, 1)
            d.rectangle([x, y1 - h1, x + bw, y1], fill=BLUE)
            d.text((x + bw / 2, y1 - h1 - 12), f"{s['median_ms_per_step']:.4f}", font=F(13, bold=True), fill=BLUE, anchor="mm")
        x += group_w + 30
    lx = 150
    d.rectangle([lx, 96, lx + 16, 110], fill=BLUE)
    d.text((lx + 24, 103), "JS engine (median, dots = runs)", font=F(13), fill=INK, anchor="lm")
    if native:
        d.rectangle([lx + 330, 96, lx + 346, 110], fill=TEAL)
        d.text((lx + 354, 103), "native Rust sidecar (wall incl. spawn + JSON transport)", font=F(13), fill=INK, anchor="lm")
    d.text((36, H - 40), "Step time only — not a frame-time or export benchmark (methodology §2.5). Deterministic workload, same machine for all bars.",
           font=F(12), fill=(90, 105, 120))
    save(img, "physics-step-time.png")


# --------------------------------------------------------------- adaptive --
def graph_adaptive():
    data = load("bench-adaptive.json")
    if not data:
        return
    snap = data.get("snapshot") or {}
    tp = data.get("targets_by_profile", {})
    profiles = ["comfortable", "balanced", "constrained", "critical"]
    W, H = 1180, 660
    img, d = new_canvas(W, H)
    title(d, W, "Adaptive Performance — computed resource budgets per profile",
          f"computeTargets() on live snapshot: {snap.get('totalMemoryMB','?')} MB total, {snap.get('availableMemoryMB','?')} MB available, {snap.get('cpuCores','?')} cores, {snap.get('storageHint','?')} — selected profile: {data.get('actual_profile','?')}")

    # left panel: memory budgets (RSS + heap), 4 groups inside 120..600
    x0, x1, y1, y0 = 120, 600, H - 120, 150
    ymax = 2400
    y_grid(d, x0, x1, y0, y1, ymax)
    axes_frame(d, x0, y0, x1, y1, xlabel="profile", ylabel="MB target")
    pitch = (x1 - x0 - 30) / 4          # ~112
    bw = pitch / 2 - 5                  # ~51
    for i, p in enumerate(profiles):
        t = tp.get(p, {})
        rss = t.get("rssTargetMB", 0)
        heap = t.get("heapTargetMB", 0)
        gx = x0 + 15 + i * pitch
        h_r = (y1 - y0) * rss / ymax
        h_h = (y1 - y0) * heap / ymax
        d.rectangle([gx, y1 - h_r, gx + bw, y1], fill=BLUE)
        d.text((gx + bw / 2, y1 - h_r - 11), f"{rss}", font=F(11, bold=True), fill=BLUE, anchor="mm")
        d.rectangle([gx + bw + 4, y1 - h_h, gx + 2 * bw + 4, y1], fill=TEAL)
        d.text((gx + 1.5 * bw + 2, y1 - h_h - 11), f"{heap}", font=F(11, bold=True), fill=TEAL, anchor="mm")
        d.text((gx + bw + 2, y1 + 22), p, font=F(12, bold=True), fill=INK, anchor="mm")
    lx = 380
    d.rectangle([lx, 100, lx + 14, 112], fill=BLUE)
    d.text((lx + 20, 106), "RSS target", font=F(12), fill=INK, anchor="lm")
    d.rectangle([lx + 110, 100, lx + 124, 112], fill=TEAL)
    d.text((lx + 130, 106), "Heap target", font=F(12), fill=INK, anchor="lm")

    # right panel: three horizontal mini-rows, each normalized to its own max
    x0b, x1b = 650, W - 50
    conc = [tp.get(p, {}).get("maxToolConcurrency", 0) for p in profiles]
    llm = [tp.get(p, {}).get("maxLLMStreamBuffer", 0) for p in profiles]
    sq = [tp.get(p, {}).get("sqliteCacheMB", 0) for p in profiles]
    rows = [("tool concurrency", conc, BLUE), ("LLM stream buffer", llm, AMBER), ("SQLite cache", sq, PURPLE)]
    d.text((x0b, y0 - 26), "concurrency & cache budgets", font=F(14, bold=True), fill=INK)
    row_h = (y1 - y0 - 30) / 3
    for k, (lab, vals, col) in enumerate(rows):
        ry = y0 + 18 + k * row_h
        vmax_r = max(vals)
        label_w = 175
        bw_r = (x1b - x0b - label_w - 60) / 4
        d.text((x0b, ry + 6), lab, font=F(12, bold=True), fill=INK)
        for i, v in enumerate(vals):
            x = x0b + label_w + i * (bw_r + 8)
            w = max(bw_r * v / vmax_r, 2)
            d.rectangle([x, ry - 6, x + w, ry + 22], fill=col)
            d.text((x + w + 6, ry + 8), str(v), font=F(12, bold=True), fill=col, anchor="lm")
            d.text((x + bw_r / 2 + 4, ry + 34), p_short := profiles[i][:5], font=F(11), fill=(90, 105, 120), anchor="mm")
    d.text((36, H - 44), "Soft budgets computed from the source configuration — not OS-enforced caps. Concurrency capped by detected CPU capacity; SQLite cache capped at 64 MB on HDD.",
           font=F(12), fill=(90, 105, 120))
    save(img, "adaptive-budgets.png")


# ------------------------------------------------------------------ voice --
def graph_voice():
    data = load("bench-voice.json")
    if not data:
        return
    W, H = 1180, 660
    img, d = new_canvas(W, H)
    title(d, W, "Voice Mode — real chunking, autocorrect and live TTS synthesis",
          f"packages/voice real code + running gateway (127.0.0.1:4747, native supertonic-3) · {data.get('date','')[:19]}")
    ch = data.get("chunker", {})
    au = data.get("autocorrect", {})
    runs = [r for r in data.get("tts_e2e", {}).get("runs", []) if r.get("audio_ready_ms")]

    # left panel: TTS per-run bars (synthesis wall ms) + audio seconds under bars
    x0, y1, y0 = 130, H - 130, 170
    if runs:
        vals = [r.get("synth_done_ms") or r["audio_ready_ms"] for r in runs]
        vmax = max(vals) * 1.25
        y_grid(d, x0, 610, y0, y1, vmax, fmt=lambda v: f"{v:.0f}")
        axes_frame(d, x0, y0, 610, y1, ylabel="synthesis wall time (ms)")
        bw = 62
        for i, r in enumerate(runs):
            x = x0 + 40 + i * (bw + 40)
            v = r.get("synth_done_ms") or r["audio_ready_ms"]
            h = (y1 - y0) * v / vmax
            col = BLUE if r["lang"] == "en" else TEAL
            d.rectangle([x, y1 - h, x + bw, y1], fill=col)
            d.text((x + bw / 2, y1 - h - 10), f"{v:.0f}", font=F(12, bold=True), fill=col, anchor="mm")
            sec = r.get("audio_seconds")
            if sec:
                d.text((x + bw / 2, y1 + 20), f"{sec:.1f}s audio", font=F(12), fill=INK, anchor="mm")
        lx = 330
        d.rectangle([lx, 128, lx + 14, 140], fill=BLUE)
        d.text((lx + 20, 134), "English", font=F(12), fill=INK, anchor="lm")
        d.rectangle([lx + 100, 128, lx + 114, 140], fill=TEAL)
        d.text((lx + 120, 134), "Arabic", font=F(12), fill=INK, anchor="lm")
        med = data.get("tts_e2e", {}).get("synth_done_ms_median")
        secs = data.get("tts_e2e", {}).get("audio_seconds_median")
        ty = 205
        if med:
            d.text((360, ty), f"median synth wall: {med:.0f} ms", font=F(13, bold=True), fill=INK, anchor="lm"); ty += 24
        if secs:
            d.text((360, ty), f"median audio produced: {secs:.1f} s", font=F(13), fill=INK, anchor="lm"); ty += 24
        if med and secs:
            d.text((360, ty), f"≈ {secs / (med / 1000):.1f}× faster than realtime", font=F(13, bold=True), fill=(70, 140, 70), anchor="lm")
    else:
        d.text((x0, y0), "gateway TTS runs unavailable in this pass", font=F(14), fill=RED)

    # right column: micro benches (text-first: sub-ms bars would be invisible)
    bx0 = 700
    d.text((bx0, 128), "StreamingChunker push latency", font=F(14, bold=True), fill=INK)
    d.text((bx0, 128), "", font=F(10), fill=INK)
    if ch.get("push_p50_ms") is not None:
        d.text((bx0 + 16, 152), f"p50 {ch['push_p50_ms']:.3f} ms · p95 {ch['push_p95_ms']:.3f} ms · max {ch['push_max_ms']:.2f} ms", font=F(12), fill=INK)
        d.text((bx0 + 16, 172), f"{ch.get('words_per_stream')} words/stream × {ch.get('iterations')} iter · {ch.get('push_calls')} pushes · {ch.get('chunks_emitted_total')} chunks · {ch.get('throughput_chars_per_sec')} chars/s", font=F(11), fill=(90, 105, 120))
    d.text((bx0, 215), "Autocorrect on ASR-noisy EN/AR strings", font=F(14, bold=True), fill=INK)
    if au.get("p50_ms") is not None:
        d.text((bx0 + 16, 239), f"p50 {au['p50_ms']:.2f} ms · p95 {au['p95_ms']:.2f} ms · max {au['max_ms']:.1f} ms", font=F(12), fill=INK)
        d.text((bx0 + 16, 259), f"{au['calls']} calls · {au['corrections_total']} corrections ({au['corrections_per_call_mean']:.2f}/call)", font=F(11), fill=(90, 105, 120))
    d.text((bx0, 305), "TTS pipeline (per run, real gateway)", font=F(14, bold=True), fill=INK)
    d.text((bx0 + 16, 329), "POST /voice/say → teacher-chunk → native supertonic-3 synthesis", font=F(12), fill=(90, 105, 120))
    d.text((bx0 + 16, 349), "→ tts-audio frames (16-bit PCM @ 44.1 kHz) → tts-done", font=F(12), fill=(90, 105, 120))
    d.text((36, H - 40), "Loopback measurement on the same host — no network latency included. First EN run includes native model cold-load.",
           font=F(12), fill=(90, 105, 120))
    save(img, "voice-tts.png")


# --------------------------------------------------------------- learning --
def graph_learning():
    colab = load("colab-bench-learning.json")
    gates = load("bench-learning-gates.json")
    if not colab:
        return
    W, H = 1180, 680
    img, d = new_canvas(W, H)
    title(d, W, "Targeted Learning — real RAG ingest + retrieval (2026-11-28 Colab campaign)",
          "external measured evidence: different machine & commit (Colab CPU VM, bun 1.3.14, a1c8ce2) — never pooled with laptop numbers")

    q = colab.get("queries", [])
    x0, y1, y0 = 130, 400, 170
    if q:
        vals = [max(x["ms"], 1) for x in q]
        vmax = max(vals) * 1.3
        y_grid(d, x0, 600, y0, y1, vmax, fmt=lambda v: f"{v:.0f}")
        axes_frame(d, x0, y0, 600, y1, xlabel="query", ylabel="latency (ms)  [log-comparable bars]")
        bw = 66
        labels = {"dense-in-book": BLUE, "bm25": TEAL, "gate-refusal": AMBER}
        for i, xq in enumerate(q):
            x = x0 + 30 + i * (bw + 26)
            v = max(xq["ms"], 1)
            h = (y1 - y0) * v / vmax
            col = labels.get(xq.get("kind"), PURPLE)
            d.rectangle([x, y1 - h, x + bw, y1], fill=col)
            d.text((x + bw / 2, y1 - h - 10), f"{xq['ms']}ms", font=F(12, bold=True), fill=col, anchor="mm")
            d.text((x + bw / 2, y1 + 18), xq.get("kind", "?")[:10], font=F(11), fill=INK, anchor="mm")
        d.text((x0, 132), f"corpus: {colab.get('book',{}).get('title','?')} — {colab.get('chunks')} chunks / {colab.get('sections')} sections / {colab.get('vectorDims')}-dim vectors",
               font=F(13), fill=INK)

    # ingest pipeline timings (log scale horizontal bars)
    t = colab.get("timings", {})
    phases = [("fetch", t.get("fetch_ms")), ("parse", t.get("parse_ms")), ("chunk", t.get("chunk_ms")),
              ("model init", t.get("model_init_ms")), ("embed 12.7k chunks", t.get("embed_ms")), ("store+retrieve", t.get("retrieval_all_ms"))]
    y = 470
    d.text((130, y - 32), "ingest pipeline wall time (s, log scale)", font=F(14, bold=True), fill=INK)
    mx = max([v for _, v in phases if v] or [1])
    for name, v in phases:
        if not v:
            continue
        w = 120 + 320 * (math.log10(v) / math.log10(mx))
        d.rectangle([260, y - 12, 260 + w, y + 8], fill=BLUE if v < 60000 else AMBER)
        d.text((250, y - 2), name, font=F(12), fill=INK, anchor="rm")
        d.text((268 + w, y - 2), f"{v/1000:.1f}s", font=F(12, bold=True), fill=INK, anchor="lm")
        y += 30
    if gates:
        d.text((700, 438), "repo gate policy sweep (computed, this laptop):", font=F(13, bold=True), fill=INK)
        d.text((700, 462), "hnswDecision() switch points recorded in", font=F(12), fill=(90, 105, 120))
        d.text((700, 480), "bench-learning-gates.json", font=F(12), fill=(90, 105, 120))
        d.text((700, 510), "dense queries: 280-494 ms · BM25: 4 ms", font=F(13, bold=True), fill=INK)
        d.text((700, 534), "embed throughput: 9.91 chunks/s", font=F(13), fill=INK)
    d.text((36, H - 36), "Evidence class: external measured (Colab). A controlled laptop retrieval campaign is defined in 06-methodology §4 and stays deferred.",
           font=F(12), fill=(90, 105, 120))
    save(img, "learning-retrieval.png")


if __name__ == "__main__":
    t0 = time.time()
    graph_physics()
    graph_adaptive()
    graph_voice()
    graph_learning()
    print(f"graphs done in {time.time()-t0:.1f}s -> {GRAPHS}")
