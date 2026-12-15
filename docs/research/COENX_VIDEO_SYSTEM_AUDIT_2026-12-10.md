# Coenx Video System Audit

**Audit date:** 2026-12-10  
**Repository:** `/home/ababado/DiveeOI-ai-learning-update`  
**Branch observed:** `task/voice-browser-e2e`  
**Scope:** Coenx engine, native renderer, CML authoring, media and audio pipeline, app integration, server tools, agent skills and prompt harness, tests and benchmarks.

This is a source-level audit of the current working tree, not a claim that every possible runtime deployment has been exercised. The Coenx package and native crate test suites were run; the live remote-model agent harness was inspected but not run. No product source files were changed during this audit. This report is the only new file.

---

## 1. Executive summary

Coenx is a **code-authored composition and playback system**, not a prompt-to-video diffusion model. An agent writes a serializable timeline/scene composition using CML plus a restricted style/script layer, or the package API directly. That composition can become either:

1. a rendered MP4, produced frame-by-frame and encoded with FFmpeg; or
2. a self-contained `.coenx4` interactive project with a browser player, embedded composition, media and fonts.

The engine is substantial. Its package tests cover authoring, validation, SVG/ImageMagick rendering, native Cairo rendering, FFmpeg output, browser Canvas/SVG playback, interactions, physics, containers and a headless Chrome demo. The current package test result is **169 passed / 0 failed (571 assertions)**; the Rust native crate is **16 passed / 0 failed**, with formatting and Clippy also clean.

The integration from “agent asked to make a video” to “user receives a reliable artifact” is much less complete than the engine itself:

- The server registers 10 Coenx tools, but the skill and reference docs instruct the agent to call `coenx_video_preview`, `coenx_video_reference` and `coenx_video_inspect`. None is registered. The preview and reference library APIs exist, but the agent cannot call them through the tool registry; `inspect` has no implementation in the package.
- The server export tool accepts CML only, defaults to `.coenx4`, does not expose its advertised renderer/profile/output-path options, and forces the native Cairo backend for MP4. The more capable renderer planner is not called.
- The production server build packages the Voice companion and its native Voice assets, but the inspected build script does not build/copy the Coenx native renderer or set `COENX_VIDEO_NATIVE`. The live E2E script works around this by injecting an explicit source-tree binary path. A packaged MP4 export is therefore at risk of failing unless deployment separately provisions the Coenx sidecar and configures that environment variable.
- The live agent E2E script is incompatible with the current tool API: it requires missing tools, asks for parameters the export schema does not accept, and checks a path that the export tool does not write.
- The verification tool has a concrete false-positive bug for `.coenx4`: it ignores the validator's returned `ok: false` and can still report `VERIFIED-OK`.
- The QA tools do not confine input paths to the instance/worktree and do not invoke the external-directory read permission check. The FFprobe helper also has no timeout.
- The app's MP4 cache is global and keyed only by relative path. It is not keyed by session/worktree, has no eviction, and is not invalidated when a file at that path changes.
- The interactive lesson builder exists in the package, but the registered `coenx_video_lesson` tool does not call it. The tool only validates the source-book/chunk association and then packs the same generic CML container as `coenx_video_pack`. Interactive lesson events are emitted but the app viewer's handler is a no-op; no app/server event consumer was found.
- There are no Coenx-specific app tests and no server Coenx tool integration tests. The strong package-level tests do not exercise the agent-to-tool-to-app delivery chain.

**Bottom line:** the rendering engine is healthy at package level; the agent-facing and packaged-app workflow is not yet a reliable, verified end-to-end system.

---

## 2. Architecture map

```text
User request
  |
  v
DiveeOI primary build agent
  |  session system prompt lists available skills
  |  skill tool loads coenx-video + focused Coenx skills
  v
10 registered coenx_video_* server tools
  |
  +-- capabilities --------------------> static capability matrix + shell probe
  |
  +-- validate ------------------------> CML/CSS/restricted-JS compiler
  |                                      + composition validation + font audit
  |
  +-- export (format=mp4) -------------> renderStandardVideo(renderer=native)
  |                                      |
  |                                      +-- TypeScript timeline/media/physics
  |                                      +-- Rust Cairo/Pango frame sidecar
  |                                      +-- FFmpeg video encoder
  |                                      +-- ffprobe result check
  |                                      v
  |                                      renders/<name>.mp4
  |
  +-- pack / lesson (default path) ----> packCoenx
  |                                      |
  |                                      +-- composition.json
  |                                      +-- coenx.json manifest
  |                                      +-- standalone player.html
  |                                      +-- embedded media/fonts
  |                                      v
  |                                      renders/<name>.coenx4
  |
  +-- make_audio ----------------------> local VoiceBridge TTS -> renders/<name>.wav
  |
  +-- check_frame / check_video /
      check_audio / verify ------------> FFmpeg + FFprobe QA tools

App session-side panel
  |
  +-- VideoSidePanelBridge watches completed Coenx tool parts
  +-- FileTabContent routes video:<relative-path>
  +-- MP4: GET /file -> base64 -> <video>
  +-- .coenx4: GET /file -> base64 -> ZIP reader -> interactive Canvas/SVG player
```

The package APIs are broader than the 10-tool server surface. A number of package functions exist without a corresponding agent tool.

---

## 3. What the engine actually is

### 3.1 Composition model

The canonical model is a serializable `VideoComposition` (currently schema version 1). It carries:

- a stage with dimensions, frame rate and background;
- scenes with frame durations, nodes, transitions and optional physics;
- visual nodes, transforms, visibility and z-order;
- keyframe animation and easing;
- reusable paths, clip paths, masks, gradients and bounded effects;
- interaction triggers and an allowlisted action AST;
- audio tracks for music, narration and sound effects;
- optional 2D and 3D scene/physics data.

The CML compiler produces this model. Validation is deliberately separate from rendering.

### 3.2 Authoring surfaces

The agent's normal authoring surface is three text inputs:

- `project.cml`: declarative scene and node markup;
- `project.css`: a restricted visual-style subset;
- `project.js`: a restricted data module that compiles to state/events, not arbitrary executable JavaScript.

The restricted script parser is not an `eval`/Function execution surface. The package does not execute model-written JavaScript. It compiles a constrained data/interaction representation.

CML supports common 2D visual nodes and controls, reusable path/clip/mask/gradient resources, animations and audio declarations. It does **not** expose `mesh3d` authoring. The full JSON/TypeScript composition model does support `mesh3d`, but the current server Coenx tools accept only CML strings. Thus the server's normal agent-tool route cannot directly create the full package model described in the skill.

### 3.3 Visual/media capabilities

The current capability matrix advertises:

- 2D shapes, text, images and interactive controls;
- vector paths, reusable paths, clip paths and alpha masks;
- linear/radial gradients and bounded filter effects;
- animated GIFs;
- local source-video nodes;
- 3D triangle meshes with CPU software projection;
- frame-based animation, transitions and audio;
- click/change/submit/key/timer interactions and state-driven actions.

A useful correction to the agent documentation: **local source-video nodes are supported in current code**. The capability matrix marks `video-nodes` supported for static SVG, native Cairo and interactive Canvas, but unsupported for interactive SVG. Static/native renderers decode local MP4/WebM/MOV/MKV source frames to cached PNGs and composite them against the composition clock. Interactive Canvas seeks a muted browser video element to the master clock. Remote URLs are rejected.

Media input bounds include 64 MB source assets, one-hour source-video duration and bounded decoded-frame caches. GIF decoding is separately capped. Media resolution accepts project-relative files, selected absolute files inside the project/temp roots, `tmp:` references and embedded data URIs; remote URLs are not accepted.

### 3.4 3D and physics boundaries

The package implements 3D as a **CPU-projected triangle-mesh path**, not a full GPU scene graph. The current skill correctly documents that it is not Three.js, a glTF renderer, skeletal animation, full PBR, shadow maps or a general shader pipeline. It has projected mesh geometry, transforms, morph targets, lights and material properties within the current renderer model.

Physics has two execution modes:

- interactive `.coenx4` playback uses the in-process TypeScript `LivePhysicsWorld` in the browser;
- offline/batch simulation can use the Rust sidecar.

The native Rust sidecar also renders Cairo/Pango frames for MP4 export. It is not spawned by the browser player. This separation is intentional: the browser cannot spawn native processes, and per-frame JSON round-trips would be a poor interactive hot path.

### 3.5 The two output formats are different products

**MP4** is a finished passive video file. The package renders frames, rasterizes/composites them, pipes frames to FFmpeg, muxes optional audio and verifies output metadata. It does not render arbitrary browser DOM, accept arbitrary CSS/GSAP, or run custom GLSL/WebGL effects.

**`.coenx4`** is an interactive ZIP container. It includes a manifest, serialized composition, standalone `player.html`, bundled runtime and referenced media/fonts. The app does not simply open that HTML file: it fetches the container, unpacks it in the browser and mounts the runtime player inside its own session panel.

The two formats share the composition model, but their backend capabilities differ. For example, interactive SVG does not support source-video nodes; native Cairo does not support select controls; interactive Canvas has a partial status for some effects depending on browser `ctx.filter`.

### 3.6 Audio generation versus audio composition

The engine can place and mix local audio tracks on the frame timeline. It does not generate music or sound effects itself.

The server exposes `coenx_video_make_audio`, which uses the existing local VoiceBridge TTS path to create a WAV from text. This covers narration/speech synthesis, not general music generation or arbitrary SFX generation. Music/SFX must be supplied as local assets unless another separately configured provider is integrated.

**There is no Coenx prompt-to-video generation model in this pipeline.** The model authors the animation/composition code; FFmpeg and the rasterizers render that code into a video. Supplied source media can be composited, but the package does not invent source footage.

---

## 4. Rendering pipeline details

### 4.1 Static SVG / ImageMagick / FFmpeg path

The standard renderer evaluates the composition timeline and scene at each frame, resolves assets and source-video/GIF frame overrides, renders SVG, rasterizes frames with ImageMagick, streams frame data to FFmpeg, adds audio and verifies the resulting MP4.

This backend supports the broad static composition feature set and has the ImageMagick runtime resolver/fallback. It is CPU rendering; FFmpeg encoding can independently select an available encoder.

### 4.2 Native Cairo / Pango / FFmpeg path

The native path is orchestrated in TypeScript but uses a separate Rust executable:

1. TypeScript evaluates keyframes, computed text and scene transitions.
2. TypeScript resolves paint, clip/mask/path data, media-frame overrides and physics poses.
3. A long-lived Rust process receives newline-delimited JSON requests.
4. Rust uses Cairo for raster drawing and Pango for text shaping; it writes PNG frames.
5. TypeScript streams each PNG into FFmpeg.
6. FFmpeg encodes the MP4; the result is probed and the temporary output is promoted to its final path.

The native binary is located via `COENX_VIDEO_NATIVE` or a local `native/coenx-video-native/target/{release,debug}` path beside the package. If neither exists, it fails with an instruction to build the native sidecar.

Native renders are serialized by a package-level render queue. The native session supports AbortSignal in the package API. Those facts are important because the server tool currently does not pass a cancellation signal to it.

### 4.3 Encoder acceleration is not GPU scene rendering

The capability matrix marks the renderers as CPU. FFmpeg may use an available NVENC encoder after a runtime probe, but that only accelerates video encoding. It does not turn Cairo or the software 3D projection into a GPU renderer.

### 4.4 Planner exists but the server tool bypasses it

The package has `selectRenderer()`, which evaluates target, required features, runtime flags and backend support, and can select a fallback. The current server export path does not use this planner. For MP4 it explicitly calls `renderStandardVideo(..., { renderer: "native" })`.

This makes the package's advertised fallback behavior different from the actual agent-tool behavior.

---

## 5. Server/agent tool surface today

The current `COENX_TOOLS` array contains these 10 tools:

| Tool | Current role | Important actual behavior |
|---|---|---|
| `coenx_video_capabilities` | Report capability matrix/environment | Checks `ffmpeg`, `ffprobe`, ImageMagick commands and counts NVENC/VAAPI encoder entries. It does not check whether the Coenx Rust sidecar exists or can start. The description says it includes fonts, but this tool does not return the font catalogue. |
| `coenx_video_validate` | Compile and validate CML/CSS/restricted JS | Accepts `cml`, optional `css` and `js`; no render. It checks composition and font families, but does not test whether referenced media can be decoded. |
| `coenx_video_export` | Render MP4 or interactive container | Accepts CML/CSS/JS, optional filename and optional format. Default is `.coenx4`; only exact `format === "mp4"` selects MP4. Output goes to `renders/<safe filename>.<ext>`. |
| `coenx_video_pack` | Pack generic interactive project | Uses the same pack path as lesson, with optional overwrite. |
| `coenx_video_lesson` | Pack a targeted-learning lesson artifact | Uses the same generic pack path as `coenx_video_pack`, with a book/chunk provenance gate and metadata. It does not call the package's structured lesson builder. |
| `coenx_video_make_audio` | Create narration | Uses VoiceBridge TTS to create WAV output; not a general music/SFX generator. |
| `coenx_video_check_frame` | Inspect one frame | One selected/default-middle frame, using luma/saturation heuristics. The description's "frame-by-frame QA" is misleading: one call checks one frame. |
| `coenx_video_check_video` | Inspect video streams and detect black/frozen segments | Uses ffprobe plus FFmpeg blackdetect/freezedetect; it does not provide visual contact sheets. |
| `coenx_video_check_audio` | Inspect audio stream and volume | Uses ffprobe/volumedetect and coarse silence/quiet thresholds. |
| `coenx_video_verify` | Consolidated check | Current `.coenx4` branch can report a false success; see findings below. MP4 checks are metadata plus a single midpoint frame and optional volume measurement, not full browser playback. |

### 5.1 The current export contract

The schema for `coenx_video_export` is effectively:

- required `cml`;
- optional `css`, `js`, `filename`, `format`.

It does **not** accept `outputPath`, `renderer`, `profile`, a JSON-composition source or an explicit overwrite flag. The tool description advertises low/balanced/quality profiles and native rendering, but those profile parameters cannot be supplied through the schema. MP4 rendering currently hardcodes native Cairo and an x264 preset of `medium`.

The output root itself is better than the older fallback: current code rejects virtual `$bunfs` instance paths, resolves the real instance/worktree and refuses to write outside the active worktree. This keeps output retrievable from the session file endpoint. It means an actual project workspace is required.

### 5.2 Skill/reference tools that the model is told to call but cannot call

The server currently registers **none** of these:

- `coenx_video_inspect`;
- `coenx_video_preview`;
- `coenx_video_reference`.

There are related package-level functions:

- `renderPreviewFrames()` exists in the package and is exported from the export module. It is bounded to at most 8 frames, 128–1280 px, 8 MB per frame and 24 MB total, via the static-SVG preview backend. It is not registered as a server tool.
- `referenceSection()` and `referenceTopics()` exist in `src/reference.ts`. They are not registered as a server tool.
- No implementation for `coenx_video_inspect` was found in the package or server source.

The core skill, tool descriptions and live E2E script all instruct the agent to use preview/reference/inspect. This means the recommended agent workflow is not executable as written.

The reference file's own "tools" section is also stale: it documents `format/source/styles/script` inputs, a JSON inspection tool and export `outputPath`/renderer/profile inputs. The registered server tools use `cml/css/js/filename/format` instead.

### 5.3 CML-only agent route versus full engine route

The package supports a richer JSON/TypeScript model, including mesh3d. The server validate/export/pack tools accept CML only, and CML v1 does not expose mesh3d. The skill therefore tells the agent it can use the full JSON model for mesh3d, but the recommended server tool surface does not provide that capability.

The CLI can operate on JSON compositions, but that is a shell/CLI workflow, not the registered Coenx tool workflow. That workflow also lacks the structured output metadata used by the app's auto-open bridge unless a separate event/manual tab is used.

---

## 6. Lesson/Targeted Learning integration

There are three different layers that should not be conflated.

### 6.1 Package lesson builder

`packages/coenx-video/src/learning.ts` contains `createInteractiveLesson()`. It builds an intro, question scenes, correct/wrong branches, feedback, a results/grade scene and replay. It enforces bounded question count and requires citations. It emits events such as:

- `tl:answer:correct`;
- `tl:answer:wrong`;
- `tl:lesson:complete`.

This is real package functionality.

### 6.2 Registered server lesson tool

The actual `coenx_video_lesson` tool does not call `createInteractiveLesson()`. It runs the same `packExecute` helper as `coenx_video_pack`, with an added provenance gate:

- book and chunk IDs must be present;
- the book must be attached to the current session;
- the chunk must have been retrieved/read in the current turn;
- the chunk row must belong to that book.

On success it adds metadata such as `sourceVerified: "true"`, `bookId` and `chunkId`, then packs the supplied CML. This validates the source identity/association; it does **not** prove that each generated claim, explanation or quiz answer is semantically grounded in the passage.

### 6.3 App event handling and grading

The browser player bubbles a `coenx:event` DOM event. The app's `CoenxInteractivePanel` passes an `onEvent` callback that currently does only `void event`. No other app/server listener for `coenx:event` or the `tl:answer:*` / `tl:lesson:complete` events was found.

Therefore no score persistence, server-side grading, mastery update or Targeted Learning feedback loop is wired through these events.

The core skill correctly warns that answer keys in a client composition are inspectable and that the interactive package is not a secure exam-grading backend. Any real assessment needs server-side answer checking and result persistence; a visible client-side "correct" state is not exam security.

---

## 7. App user experience and delivery

### 7.1 Auto-open bridge

The app mounts `VideoSidePanelBridge` inside `SessionSidePanel`. It listens for the manual `diveeoi:open-video-preview` event and watches current session tool parts. On a completed Coenx export/pack/lesson tool call, it reads `state.metadata.outputPath`, converts it into a `video:<relative path>` tab and opens/focuses that tab.

The relevant tab is handled in `FileTabContent`:

- `.mp4` and other video files mount `VideoPreviewPanel` and a native HTML `<video controls autoplay loop playsinline>`;
- `.coenx4` mounts `CoenxInteractivePanel`, reads/unpacks the container and mounts the in-app interactive runtime.

### 7.2 MP4 cache issue

`video-preview-panel.tsx` uses a module-global `Map<string, Promise<string>>` keyed only by the relative path. The cache key does not include session ID, instance/worktree, file identity or modification time. It has no size limit, expiry or invalidation on successful load.

Consequences:

- two sessions that both contain `renders/coenx-video.mp4` can reuse the first session's cached data URL;
- overwriting a video at the same path can keep showing the old file;
- all cached full-file base64 data URLs remain resident for the lifetime of the module.

The panel also downloads the entire file through the base64 file endpoint rather than using a streaming/range-based media URL. That is acceptable for small files but can create large transient JS memory pressure for long/high-resolution exports.

### 7.3 Interactive panel

The interactive app player:

- fetches the complete `.coenx4` file from the file endpoint;
- base64-decodes it to a `Uint8Array`;
- unpacks the ZIP in the browser;
- mounts the Canvas/SVG player paused;
- caps playback at 30 FPS and device pixel ratio at 1.5;
- exposes play/pause/restart controls;
- destroys the runtime handle when the composition changes/unmounts.

This is a real app integration path, not just a standalone CLI demo.

---

## 8. Agent skills and harness

### 8.1 Skill inventory

The project has 20 Coenx skills under `.agents/skills`, and 20 matching embedded copies under `packages/db/src/plugin/skill/bundled`. All 20 matching files are byte-identical in the current tree.

The skills cover:

- overall Coenx authoring;
- CML/CSS/restricted script language;
- rendering/backend choice and validation;
- storyboard, style, SVG motion and motion design;
- typography and bundled fonts;
- accessibility;
- interactive experiences;
- learning lessons;
- physics;
- sound design;
- transcript-based B-roll/motion cutaways;
- object separation;
- default, engaging and high-energy explainer styles.

Skill discovery loads embedded skills and scans project/global skill directories. The session system prompt includes the available skill names/descriptions. The model calls the `skill` tool to load the full instructions and related files. The primary build agent has normal tool permissions; explore/research agents deliberately deny most execution tools and are primarily read/search agents. Video creation should happen through the primary build/general execution path rather than a read-only explore/research agent.

### 8.2 Skill contradictions

The main `coenx-video` skill says the standard renderer cannot composite arbitrary source-video clips. Current `capabilities.ts`, `media-frames.ts` and `media-frames.test.ts` say local source-video nodes are implemented in static SVG/native Cairo/interactive Canvas. The shared skill is byte-identical to the embedded copy, so the stale restriction reaches both skill sources.

The same skill tells the agent to preview representative frames and consult reference topics, but those server tools are not registered.

### 8.3 Live agent E2E harness is stale

`packages/server/script/coenx-e2e-live.ts` claims to validate a real LLM calling:

1. `coenx_video_validate`;
2. `coenx_video_inspect`;
3. `coenx_video_preview`;
4. `coenx_video_export`.

It then requires those tool names to appear in the durable session transcript. The inspect and preview tools do not exist in the current registry, so this acceptance condition cannot be met by the current tool surface.

The prompt also asks export to write `out/e2e.mp4` and supplies `profile low` / `renderer auto`; the actual export schema has no `outputPath`, `profile` or `renderer` fields. The server tool writes to `renders/<filename>.mp4`, not `out/e2e.mp4`. The script will therefore fail its expected-tool/path assertions or force the model to attempt an unsupported tool contract.

The harness injects `COENX_VIDEO_NATIVE` with a source-tree binary path, which is further evidence that it bypasses the packaged-sidecar problem. It uses a remote OpenCode Zen model/provider and models.dev catalogue, so even after repair it is a live network/model integration test, not a deterministic local unit test.

The harness was not run during this audit.

---

## 9. Packaging and deployment

The Coenx package's native lookup checks:

1. `COENX_VIDEO_NATIVE`, if configured;
2. `packages/coenx-video/native/coenx-video-native/target/release/coenx-video-native`;
3. the corresponding debug path.

The local release binary exists in this developer worktree. The server's inspected build script explicitly builds and copies the Voice gateway and its Voice native sidecar/data. It contains no matching Coenx renderer build/copy step and no default `COENX_VIDEO_NATIVE` injection.

At the same time, the current server MP4 export hardcodes `renderer: "native"`, rather than asking the planner to select native when present and fall back to static SVG when missing. The capabilities tool probes FFmpeg/ImageMagick and hardware encoder entries but not the Coenx native binary or its Cairo/Pango runtime dependencies.

**Deployment implication:** the package-level native tests pass because the local native executable exists. That does not establish that the compiled DiveeOI server distribution contains or can locate that executable. Unless the installer/build/deployment provisions it separately and sets `COENX_VIDEO_NATIVE`, the agent's MP4 path is not proven to work in the packaged app.

The server output root change is a positive fix: the tool now rejects virtual `$bunfs` project paths and refuses to write outside the real instance/worktree. A real project workspace is required, which keeps generated files available through the session file endpoint.

---

## 10. Verification and safety findings

### P1 — `coenx_video_verify` can falsely validate an invalid container

The package `validateCoenx()` deliberately returns a result object `{ ok, issues, manifest }`; validation failures normally do not throw.

The server verifier wraps any non-throwing return as `{ ok: true, validated }` and only marks the final verdict failed if the import/function throws. It never checks `validated.ok`. Therefore an invalid `.coenx4` can be reported as `VERIFIED-OK`.

The MP4 verification branch is also narrower than its description: it probes streams, extracts one midpoint frame and checks its luma. If an audio stream exists but is silent, it records `audio: "silent-track"` but does not flip the overall `ok` flag to false. It does not run a full decode or real browser playback test.

### P1 — QA tools are not path-confined

`absFromInstance()` accepts an absolute path as-is or joins a supplied relative path to the instance directory. It does not resolve/check the resulting real path against the instance/worktree. The check-frame/video/audio/verify tools accept `_ctx` but do not call the external-directory permission helper used by ordinary file tools.

That means an agent can ask these tools to run FFprobe/FFmpeg against an absolute path or a parent-traversal path outside its project without the normal external-directory read approval. Their outputs are metadata/metrics rather than file contents, but this still leaks information about files the agent was not otherwise authorized to read.

`probeSafe()` starts FFprobe and reads its complete stdout/stderr without an explicit timeout or output bound. The general FFmpeg `runCmd()` has a timeout, but buffers full stdout/stderr and does not connect the tool's cancellation signal.

### P1 — Packaged MP4 rendering is not established

The agent export tool hardcodes native Cairo. The server package build does not provision the Coenx native sidecar, and the capabilities probe does not detect its availability. The renderer planner already supports a runtime-aware fallback but is not used by the tool.

This should be treated as a packaged-deployment blocker until the Coenx sidecar is shipped/configured or the server chooses a working backend automatically.

### P1 — Agent E2E acceptance harness does not match the tool contract

Missing tool names, unsupported export fields and wrong expected output path make the checked-in live E2E script invalid against the current registry.

### P2 — Export does not explicitly ask for edit permission or cancellation

Unlike the pack and make-audio tools, `coenx_video_export` receives `_ctx` and writes into `renders` without an explicit `ctx.ask({ permission: "edit" })` step. The output is confined to the project root, but the expected approval semantics are inconsistent with the sibling tools and ordinary file-writing tools.

The package renderer supports AbortSignal, but the server export tool does not pass a tool cancellation signal into `renderStandardVideo`. A long render can therefore continue after the requesting tool call is cancelled.

### P2 — Lesson artifact is not a complete Targeted Learning integration

The source identity gate is meaningful and better than no provenance check, but it is not content grounding. The tool packs caller-supplied CML and metadata; it does not call the lesson builder, validate each question against retrieved source text, persist scores or feed events back into Targeted Learning.

The browser events are currently ignored by the app.

### P2 — App MP4 cache crosses session boundaries

The global path-only cache can serve stale content when different sessions have the same relative path or when a path is overwritten. It also grows without eviction and stores complete base64 media strings.

### P2 — QA heuristics can misclassify intentional design

- A grayscale/monochrome frame is marked `SUSPECT (no color)`, even when intentionally designed that way.
- A deliberate static hold can trip FFmpeg's `freezedetect` and make `check_video` return `ISSUES`.
- A single midpoint frame cannot establish visual correctness across a video.

### P2 — Documentation/tool API drift

The skill tells agents source-video nodes are unsupported even though they are implemented. The tool/reference prompts tell agents to call preview/reference/inspect tools that are missing. The reference section documents parameter shapes that differ from the actual registered schema. This makes the model's operating instructions materially inaccurate.

---

## 11. Test and benchmark evidence

### Package tests run in this audit

| Check | Result |
|---|---:|
| `packages/coenx-video` typecheck | Passed |
| `packages/coenx-video` Bun tests | **169 passed, 0 failed, 571 assertions, 23 files** |
| Canvas browser runtime tests | Passed as part of package suite |
| SVG browser runtime tests | Passed as part of package suite |
| Headless Chrome world demo | Passed as part of package suite |
| Rust `cargo fmt --all -- --check` | Passed |
| Rust `cargo test --offline` | **16 passed, 0 failed** |
| Rust `cargo clippy --offline -- -D warnings` | Passed |
| App Coenx/video tests | None found |
| Server Coenx tool integration tests | None found |

The package tests demonstrate that the engine and its internal backends work on this developer machine with the local system dependencies and native binary. They do not prove that the live agent tool chain, app file panel, lesson event handling or packaged executable works end-to-end.

### Performance evidence

The current live physics benchmark uses 44 bodies (40 dynamic bodies plus four static walls), a fixed 1/30-second timestep, 60 warm-up steps and 900 timed steps, taking the median of five measured runs. The Dec 4 feature-status report records **0.0629 ms per physics step** and 366 collision events.

This is a physics microbenchmark, not video rendering performance. It excludes browser painting, media decoding, frame rasterization, image compositing, FFmpeg encoding and full MP4 export. The native physics benchmark includes process spawn/JSON costs and reports its own simulation share; it should not be presented as a native-vs-browser full-render comparison.

No full MP4 throughput, frame p50/p95, render-size scaling, visual quality, interactive input latency or cross-device stability result was found in the current status material.

---

## 12. Priority remediation plan

1. **Fix the verifier first.** Check `validateCoenx(...).ok` and propagate its issues into the final verdict. Decide whether a silent audio track is a failure, warning or allowed state; encode that policy explicitly. Add negative tests for invalid containers and silent outputs.
2. **Confine all QA input paths.** Resolve real paths, require containment in the instance/worktree or explicit external-directory permission, reject symlink escapes and absolute paths by default. Add process timeouts/output caps to FFprobe as well as FFmpeg and thread cancellation through.
3. **Repair the agent tool contract.** Either register `inspect`, `preview` and `reference` with schemas that match the package APIs, or remove those tool names from descriptions/skills/harness. Give preview a projectRoot and safe file-asset resolution. Consider a typed JSON composition path for features unavailable in CML.
4. **Make export schema and behavior truthful.** Use a format enum; expose the supported profile/backend/overwrite controls or remove those claims from the description. Default ordinary "video" requests to MP4 if that is the product decision, and require explicit interactive output for `.coenx4`.
5. **Fix renderer deployment.** Build/package the Coenx Rust sidecar for each supported target, ship required Cairo/Pango runtime dependencies, configure `COENX_VIDEO_NATIVE`, and probe actual sidecar startup. Or call `selectRenderer()` and fall back to static SVG when native is absent/unsupported.
6. **Repair the live agent E2E script.** Use only registered tools and exact schemas, verify the actual `renders/<name>.mp4` output path, inject the native sidecar only if required, save transcript/logs and add a reproducible deterministic fake-model tool-chain test alongside the live remote-model test.
7. **Complete lesson integration.** Call `createInteractiveLesson()` from the lesson tool or remove the claim that this is a structured lesson builder. Add content/claim citations and question/source checks, keep private answer keys server-side for assessed work, and consume events to persist results in a trusted backend.
8. **Harden the app cache and test it.** Key media cache by session/instance plus path and file identity/version; bound its size and evict on close/change. Add app tests for auto-open, session isolation, stale overwrite, .coenx4 loading and event propagation.
9. **Update the agent skills/reference docs.** Correct the source-video capability statement, clearly distinguish supported local video compositing from generated footage, and keep the docs generated/checked against the capability matrix and actual schemas.
10. **Add full pipeline observability/benchmarks.** Separate physics, rasterization, media decode, FFmpeg encode and end-to-end render times; record output dimensions/FPS, frame p50/p95, bytes, backend, encoder and cancellation outcomes. Test the built packaged app, not just the source tree.

---

## 13. Source map

Core package:

- `packages/coenx-video/README.md`
- `packages/coenx-video/AGENTS.md`
- `packages/coenx-video/src/model/types.ts`
- `packages/coenx-video/src/model/validate.ts`
- `packages/coenx-video/src/format/`
- `packages/coenx-video/src/animation/`
- `packages/coenx-video/src/render/standard.ts`
- `packages/coenx-video/src/render/native-video.ts`
- `packages/coenx-video/src/render/native.ts`
- `packages/coenx-video/src/render/media-frames.ts`
- `packages/coenx-video/src/runtime/player.ts`
- `packages/coenx-video/src/interactive/`
- `packages/coenx-video/src/physics/`
- `packages/coenx-video/src/learning.ts`
- `packages/coenx-video/src/capabilities.ts`
- `packages/coenx-video/src/planner.ts`
- `packages/coenx-video/src/preview.ts`
- `packages/coenx-video/src/reference.ts`
- `packages/coenx-video/src/container/`
- `packages/coenx-video/native/coenx-video-native/`

Server/agent:

- `packages/server/src/tool/coenx-video.ts`
- `packages/server/src/tool/coenx-video-lesson.ts`
- `packages/server/src/tool/registry.ts`
- `packages/server/src/agent/agent.ts`
- `packages/server/src/session/system.ts`
- `packages/server/src/skill/index.ts`
- `packages/server/script/build.ts`
- `packages/server/script/coenx-e2e-live.ts`

App:

- `packages/app/src/pages/session/video-side-tabs.tsx`
- `packages/app/src/pages/session/video-tabs.ts`
- `packages/app/src/pages/session/file-tabs.tsx`
- `packages/app/src/pages/session/video-preview-panel.tsx`
- `packages/app/src/pages/session/coenx-interactive-panel.tsx`
- `packages/app/src/pages/session/session-side-panel.tsx`

Agent skills:

- `.agents/skills/coenx-video/`
- `.agents/skills/coenx-video-*/`
- `packages/db/src/plugin/skill/bundled/coenx-video*/`

Tests/benchmarks:

- `packages/coenx-video/test/`
- `packages/coenx-video/native/coenx-video-native/src/`
- `packages/coenx-video/scripts/bench-live-physics.ts`
- `packages/coenx-video/scripts/bench-native-physics.ts`
- `packages/server/script/coenx-e2e-live.ts`

The Dec 4 `docs/research/FEATURE_STATUS_2026-12-04.md` contains older source-audit notes. Its claims about the old global output fallback and absence of a lesson source gate are superseded by current code; its warnings about missing preview/reference tools and missing full-export benchmarking remain relevant.
