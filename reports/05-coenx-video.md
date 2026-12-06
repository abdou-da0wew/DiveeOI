# Coenx Video: Rendering Pipeline, Tool Integration, and Packaging Findings

## 1. Assessment

Coenx Video supports conventional MP4 export and interactive `.coenx4` projects. Its design includes serializable composition data, a constrained compilation layer, assets, scene/state behavior, and a multi-backend rendering pipeline. The main problems found are integration mismatches: packaged output can be written outside the instance file-serving scope; the lesson tool does not use the structured lesson builder; and prompt descriptions refer to tools absent from the runtime registry.

## 2. Architecture

The central model is a serializable `VideoComposition`. CML, CSS, and a restricted JavaScript-like data language are compiled into composition data rather than arbitrary user code. Output modes include MP4 and interactive `.coenx4` projects. The interactive player can use Canvas/SVG, HTML controls, state/events, scene transitions, audio, live 2D physics, 3D mesh projection, and effects.

The renderer uses SVG/ImageMagick and/or Rust/Cairo plus FFmpeg depending on path and environment. Fonts, images, video, and audio assets participate in the composition pipeline.

## 3. Registered tool surface

The inspected server registry includes `coenx_video_capabilities`, `coenx_video_validate`, `coenx_video_export`, `coenx_video_pack`, `coenx_video_lesson`, `coenx_video_make_audio`, `coenx_video_check_frame`, `coenx_video_check_video`, `coenx_video_check_audio`, and `coenx_video_verify`.

Prompt/tool descriptions mention `coenx_video_preview` and `coenx_video_reference`, but those names were not registered in the current server tool registry inspected.

## 4. Findings

### COE-01: Packaged render fallback writes outside instance directory

**Severity: High. Confidence: Confirmed path mismatch.** In packaged-binary mode, the `$bunfs` fallback writes to a user data location resembling `~/.local/share/diveeoi/renders/renders/`. The path is computed relative to the original virtual instance directory. The app file-serving endpoint validates paths against the instance directory and rejects paths outside it.

**Impact:** A render can complete while the session UI cannot open or download the resulting artifact.

**Fix:** Introduce one output-path resolver returning both physical path and logical artifact ID. Renderer and file-serving endpoint must share the same storage contract. Prefer an instance-scoped managed output directory or register external artifacts through an explicit safe allowlist/metadata record. Do not weaken path traversal protections to make the file visible.

### COE-02: Audio output does not share the packaged fallback

**Severity: Medium. Confidence: Confirmed path asymmetry.** The audio tool writes directly into `instance.directory/renders` and does not use the video renderer's packaged fallback.

**Impact:** Audio and video can behave differently in packaged mode; one may succeed while the other fails due to directory availability or permissions.

**Fix:** Route audio and video writes through the same artifact-storage abstraction and test development and packaged modes.

### COE-03: Lesson tool does not use the structured interactive-lesson builder

**Severity: Medium. Confidence: Confirmed integration mismatch.** `packages/coenx-video/src/learning.ts` contains `createInteractiveLesson()`, but registered `coenx_video_lesson` behaves effectively like generic CML packing. It does not use the structured builder or independently verify citations from retrieval. An older structured lesson tool under `packages/db` was not registered in the current server registry.

**Impact:** The tool name implies a lesson-specific workflow, but the registered implementation does not necessarily create the intended structured interactive lesson or enforce evidence linkage.

**Fix:** Decide whether this is a generic packer or structured lesson generator. If the latter, wire `createInteractiveLesson()` into the registered handler, pass trusted retrieval evidence, and validate citation references before export. Remove or mark stale duplicate implementations.

### COE-04: Prompt descriptions mention unregistered tools

**Severity: Medium. Confidence: Confirmed registry/description mismatch.** Prompt descriptions mention `coenx_video_preview` and `coenx_video_reference`, but neither was registered in the inspected server registry.

**Impact:** The model can be instructed to call a tool that does not exist, wasting turns and producing confusing tool errors.

**Fix:** Generate capability descriptions from the runtime registry, or remove unavailable tool references. If registering them, define schemas, permissions, and tests.

### COE-05: Renderer telemetry and fixtures are incomplete

**Severity: Medium. Confidence: Observed engineering gap.** Validation/check tools exist, but telemetry and fixture coverage were not complete enough to classify failures across native rendering, font conversion, asset loading, and MP4 encoding.

**Impact:** It is difficult to distinguish invalid composition input, missing dependencies, renderer crash, timeout, and corrupt output.

**Recommendation:** Maintain deterministic fixtures for shapes, text/fonts, images, audio, transitions, 3D projection, and a short MP4. Record stage timings, exit codes, stderr, dimensions, duration, and codec metadata.

### COE-06: Native renderer tests have environment-sensitive failures

**Severity: Medium. Confidence: Confirmed from recorded run; root cause not fully isolated.** TypeScript package typecheck passed. Full Bun tests failed because custom font conversion lacked Python `fontTools`, and the first native MP4 render exceeded a 30-second timeout. Subsequent tests failed because a native render was already active. Rust tests passed 16/16, but `cargo fmt --check` failed on `src/render/effect.rs`, and Clippy failed on `apply_vignette` due to `too_many_arguments`.

**Impact:** The suite is not reliably reproducible in a clean/constrained environment. A timeout can cascade if child processes are not isolated or cleaned up.

**Fix:** Preflight/document Python font dependencies; separate fast unit tests from native integration tests; set timeouts based on measured render budgets; terminate child processes in `finally`; serialize or isolate fixtures; resolve formatting and Clippy findings or document intentional exceptions.

## 5. Test evidence

- Coenx TypeScript package typecheck: **passed**.
- Rust tests: **16/16 passed** in the earlier run.
- Full Bun tests: **failed** due to missing `fontTools` and native MP4 timeout/cascade.
- `cargo fmt --check`: **failed** on `src/render/effect.rs`.
- Clippy: **failed** on `apply_vignette` (`too_many_arguments`).

These are different classes of failure. Missing `fontTools` is a dependency/preflight issue; timeout may be resource or implementation related; formatting and Clippy are maintainability issues.

## 6. Acceptance criteria

Packaged and development renders resolve to a path the session file API can safely serve. Audio and video share the same storage contract. The lesson tool invokes the structured builder or is accurately renamed. Every tool mentioned in prompts exists in the registry. Clean environments can run fast tests, while native integration tests have explicit dependencies and deterministic cleanup. A short MP4 renders and is retrievable from the packaged session UI.
