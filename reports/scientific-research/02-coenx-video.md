# Coenx Video: Scientific and Systems Analysis

## 1. Abstract

Coenx Video is a structured media-generation subsystem inside DiveeOI. It represents a video as serializable composition data, compiles authoring inputs into that representation, and supports both conventional rendered output and interactive project output. The implementation combines scene description, SVG generation, image decoding/rasterization, optional native Cairo rendering, FFmpeg encoding, an interactive player, and 2D/3D simulation components.

The central scientific question is not whether a video can be exported, but how rendering cost, simulation cost, output quality, and interaction latency scale as composition complexity increases. A current repository microbenchmark provides one useful but narrow measurement: 44 bodies in a live 2D physics world achieved a median 0.0629 ms per simulation step in five runs. This does not measure full-frame rendering, asset decoding, FFmpeg encoding, or browser presentation.

## 2. System architecture

### 2.1 Composition model

The central data model is a serializable `VideoComposition`. The authoring/compiler path converts constrained CML, CSS-like declarations, and a restricted JavaScript-like expression format into structured composition data. The intent is to keep the media project declarative and inspectable rather than execute arbitrary user-authored JavaScript as the renderer's source of truth.

This separation has several benefits:

- Composition can be validated before rendering.
- A project can be serialized, packed, and reopened.
- The renderer can operate on a stable intermediate representation.
- Interactive state and scene transitions can be represented explicitly.
- Static export and interactive playback can share the same composition model.

A compiler architecture also creates a correctness obligation: source syntax, intermediate representation, validator, and runtime must agree on supported features. A construct accepted by the compiler but ignored by a renderer is a semantic mismatch, not a harmless rendering detail.

### 2.2 Standard video export

The documented default MP4 path uses SVG plus ImageMagick for rasterization/decoding and FFmpeg for encoding. ImageMagick is a compatibility rasterizer and decoder, not a 3D rendering engine. FFmpeg performs the encoding and muxing work.

A typical cost model is:

[
T_{total} = T_{compile} + N(T_{scene}+T_{raster}+T_{asset}) + T_{encode}+T_{mux}
]

where (N) is the number of frames. This decomposition is important because a slow export can be caused by scene generation, rasterization, repeated asset decoding, or encoding. Reporting only total export duration cannot identify the bottleneck.

The renderer caches or reuses some asset work, including native image surfaces and decoded assets. Such caches reduce repeated work but must be bounded: unbounded decoded image caches can turn a speed optimization into memory pressure.

### 2.3 Optional native renderer

The package includes an opt-in Rust/Cairo path. Rust owns per-frame composition and image placement; unsupported source image formats can be decoded by ImageMagick into bounded PNG assets. The README describes path restrictions: local images and data-image URIs are supported, while remote paths, project-root escapes, external SVG references, and selected SVG nodes are rejected.

This design is relevant to both security and reproducibility. Restricting external references prevents an exported composition from reading arbitrary files or depending on mutable network resources. Bounded decoded dimensions reduce decompression-bomb risk and memory spikes.

The native path is not automatically superior to the SVG path. Cairo may improve predictable native rasterization, but parity, text shaping, filters, codecs, image decoding, and packaging must be tested. The project documentation itself treats a future Skia backend as a candidate to benchmark rather than a replacement already justified by evidence.

### 2.4 Interactive projects

The interactive `.coenx4` format has a player with Canvas/SVG rendering, HTML controls, state and event handling, scene transitions, audio, live 2D physics, and 3D mesh projection. This creates a second performance domain distinct from MP4 export:

- Static export is dominated by total frame-generation and encoding throughput.
- Interactive playback is dominated by per-frame work, event-loop responsiveness, input latency, and stable simulation.

A static export can take minutes and still be correct. An interactive scene that misses frame deadlines can feel broken even when the same scene exports successfully.

### 2.5 Physics and numerical integration

The live physics implementation uses a fixed simulation timestep in its benchmark. Fixed-step integration makes numerical behavior less dependent on variable render-frame duration. A render loop can accumulate elapsed wall-clock time and execute zero or more fixed simulation steps before drawing.

For target frame rate (f), the nominal frame budget is:

[
B_f = rac{1000}{f} 	ext{ms}
]

At 60 frames/s, (B_f approx 16.67) ms; at 30 frames/s, (B_f approx 33.33) ms. The simulation must share this budget with scene updates, layout, paint, compositing, and other browser work. A physics step being fast does not prove the entire frame meets its deadline [R19, R20].

The key numerical risks are timestep instability, tunneling, collision-order dependence, floating-point divergence, and excessive catch-up steps after a stalled frame. Deterministic tests should compare state hashes and collision-event sequences across repeated runs with identical seeds.

## 3. Scientific performance model

### 3.1 Workload variables

Important independent variables include:

- Number of scene nodes and animated properties.
- Number of dynamic and static physics bodies.
- Collision density and constraint count.
- 2D versus 3D projection.
- Text complexity, Arabic shaping, and font count.
- Image dimensions, image count, and asset reuse.
- SVG filter complexity and transparency.
- Output resolution, frame rate, duration, and codec.
- Renderer backend and encoder preset.

### 3.2 Dependent variables

Measure:

- Physics simulation time per step.
- Scene compilation time.
- Rasterization time per frame.
- Encoding time per output second.
- Total render time and render-time factor.
- p50/p95 frame time and missed-frame ratio.
- Peak RSS and GPU memory where applicable.
- Output file size, bitrate, and decoded dimensions.
- Visual fidelity against a reference render.
- Interactive input-to-visible-response latency.

### 3.3 Quality/performance trade-off

Encoding speed and quality are not independent. FFmpeg encoder options and presets can trade CPU time against compression efficiency or visual quality [R18]. A fast preset is not necessarily a higher-quality result. Every performance comparison must hold codec, resolution, frame rate, bitrate/CRF, pixel format, and quality settings constant or explicitly report them.

For image/video quality, objective metrics such as PSNR and SSIM can help compare rendered frames, but they do not fully represent perceived quality. Visual inspection remains necessary for text clipping, font fallback, temporal flicker, aliasing, and transition correctness.

## 4. Direct benchmark from this research pass

The repository script is `packages/coenx-video/scripts/bench-live-physics.ts`.

| Parameter | Value |
|---|---:|
| World size | 960 × 540 |
| Bodies | 44 total |
| Dynamic bodies | 40 |
| Static chamber boundaries | 4 |
| Simulation timestep | 1/30 s |
| Warm-up | 60 steps |
| Measured steps per run | 900 |
| Measured repetitions | 5 |
| Statistic | Median |
| Median step time | **0.0629 ms** |
| Individual samples | 0.060, 0.062, 0.063, 0.063, 0.066 ms |
| Reported collision events | 366 |

The benchmark performs one unreported warm-up run before collecting the five samples. Each measured run also performs 60 warm-up steps before timing the 900 measured steps.

The measured median is approximately 0.19% of a 33.3 ms 30-FPS frame budget if exactly one physics step is executed per frame. This ratio is only an arithmetic comparison. The benchmark does not include the rest of the frame and must not be described as proving 30-FPS rendering.

The reported collision count is a useful coarse determinism signal, but a stronger test should compare the ordered collision-event sequence and final body states, not only the total count.

### Historical result in repository documentation

`docs/optimization.md` records a 2026-11-27 low-end-hardware pass in which a 44-body, collision-heavy, 900-step benchmark changed from 0.0537 ms/step to 0.0392 ms/step, a reported 27% reduction, with 366 collision events preserved.

That is a historical measurement on a separately described reference machine. The current 0.0629 ms result must not be compared as a regression or improvement unless hardware, runtime version, power mode, commit, and test conditions are shown to match.

## 5. Findings and limitations

### COENX-SCI-01: Physics microbenchmark coverage is narrow

The script measures `LivePhysicsWorld.step()`, not the complete renderer. It cannot establish export throughput, visual quality, frame pacing, or memory behavior.

**Required experiment:** instrument compile, simulation, scene generation, rasterization, encoding, and muxing as separate stages.

### COENX-SCI-02: No complete render-quality benchmark was found

The source contains validation and frame/video checking tools, but this investigation did not identify a reproducible reference dataset that measures output fidelity across backends and media features.

**Required experiment:** create golden frames for Arabic and Latin text, images, gradients, masks, shadows, transitions, 3D projections, and audio/video synchronization. Compare pixel metrics and human review.

### COENX-SCI-03: Native and standard backend parity must be established

The Rust/Cairo path is optional. A benchmark comparing it with SVG/ImageMagick must use the same composition, output dimensions, font files, asset bytes, and quality settings. It must report feature parity failures separately from speed.

### COENX-SCI-04: Renderer packaging is part of performance correctness

The prior engineering audit found a packaged output-path mismatch: a fallback render location can be outside the instance directory accepted by the session file endpoint. A successful encoder process is not sufficient if the session cannot retrieve the output. Audio and video should use one artifact-storage contract.

### COENX-SCI-05: Interactive physics and MP4 export need separate SLOs

The interactive player should be judged by p95 frame time, input latency, and missed frames. MP4 export should be judged by render-time factor, output integrity, encoding quality, and memory peak. Combining these into one “video performance” number hides important failure modes.

## 6. Proposed Coenx experiment

1. Create 5 deterministic scenes with 10, 40, 100, 250, and 500 dynamic bodies.
2. Create a second scene family varying text, image, filter, and 3D complexity independently.
3. Run each scene through SVG/ImageMagick and Rust/Cairo where feature parity allows.
4. Export at 720p and 1080p, 30 and 60 FPS, with identical FFmpeg codec settings.
5. Repeat at least 10 warm runs per condition and 3 cold-start runs.
6. Capture stage timings, RSS, CPU time, frame-time distribution, output size, and decoded-frame quality.
7. Use fixed seeds and compare final physics state plus ordered collision events.
8. Report median, p95, confidence intervals, and failed/unsupported feature counts.

## 7. Conclusion

Coenx Video is a multi-stage media system, not merely an FFmpeg wrapper. Its declarative composition model, separate interactive runtime, optional native renderer, and physics engine are technically meaningful. The current direct measurement supports the narrow claim that the 44-body physics step is inexpensive under the measured environment. It does not establish that full export or interactive playback is fast at all resolutions and scene complexities.

**Scientific status:** narrow simulation performance measured; end-to-end render throughput and visual quality remain unverified.
