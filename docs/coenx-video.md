# coenx-video: architecture and agent skills

`@diveeoi/coenx-video` is the shared code-authored video engine intended for both the general-purpose agent and Targeted Learning. Its model supports two distinct output contracts: ordinary MP4 and an interactive browser project.

> **Composition v2 status (2026-12-16):** Phase 3 COX-3.1–3.5 is implemented and accepted. The canonical typed builder and CML compiler write composition v2 by default; supported v1 JSON/CML/container inputs normalize at ingress; the interactive compiler and .coenx4 pack write v2. The existing player/MP4 renderer still executes through a guarded v1 compatibility projection and rejects unsupported v2-only runtime features. This phase does not claim a native v2 solver or renderer. Acceptance evidence: docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md.

## Package layout

- `packages/coenx-video/src/model/`: serializable composition types and validation.
- `src/authoring/`: TypeScript scene and node builders.
- `src/animation/`: deterministic frame/keyframe evaluation.
- `src/interactive/`: safe expression AST and state/event/action engine.
- `src/runtime/`: Canvas drawing, HTML form controls and interactive playback.
- `src/render/`: SVG scene drawing, CPU 3D projection/lighting, native Cairo frame bridge, audio filter graph and FFmpeg MP4 renderer.
- `src/physics/` and `src/native/`: 2D and 3D TypeScript physics, plus the batched Rust sidecar client.
- `src/compiler/`: interactive project packaging.
- `native/coenx-video-native/`: Rust sidecar for deterministic batched physics and Cairo/Pango frame rasterization.

See `packages/coenx-video/README.md` and `packages/coenx-video/AGENTS.md` for code contracts and commands.

## Two output pipelines

### Standard video

The author creates one versioned `VideoComposition`. Validation checks the stage, nodes, animations, interactions, audio and resource profile. The renderer evaluates scene frames, rasterizes bounded SVG batches, sends raw RGB frames to FFmpeg, muxes local audio tracks and verifies the completed MP4 with ffprobe before finalizing the output path. The result is an ordinary MP4 and does not need the DiveeOI player.

### Interactive video

The compiler packages the same composition model as JSON plus a bundled browser player. Playback draws Canvas visuals and positions real HTML buttons, inputs and selects above the canvas. A restricted expression AST evaluates conditions, while actions update state, change scenes, show/hide nodes, emit events, show feedback and trigger audio. It does not evaluate arbitrary JavaScript from a composition.

The compiled project is a web deliverable, not an MP4. Serve it over HTTP so the player can fetch its JSON and media. The embedding page receives bubbling `coenx:event`, `coenx:state` and `coenx:scenechange` events; the player handle also exposes state and playback controls. Frame timers and global timeline events catch up when playback skips frames, and scene-local timers re-arm on scene re-entry. This is a first-class product direction, but application-level persistence, student progress integration, permission-aware tool registration and broad device QA remain integration work before it should be described as production complete.

## World model (interactive scenes as worlds)

Scenes can behave like small worlds. The interaction model supports:

- **Triggers**: `click`, `submit`, `change`, `key`, `timer`, plus `hover` (with optional `phase: "enter" | "leave"`), `drag` (with optional `phase: "start" | "move" | "end"`, fired after a 4px threshold with grab-offset tracking so bodies do not jump) and `collide` (fired by the live physics step once per new overlap, with optional `withId`).
- **Expressions**: comparisons and boolean logic, arithmetic (`add`/`sub`/`mul`/`div`/`mod`), `concat`, `min`/`max`, `abs`/`round`/`floor`/`ceil`, `clamp`, bounded `random` and a ternary `if`. Actions can reference the triggering event's pointer coordinates (`event.x` / `event.y`).
- **Actions (statements)**: `set`, `increment`, `goto`, `gotoFrame` (scene-local), `show`/`hide`, `run` (nested statement lists, depth-bounded), `setNode` (text/x/y/rotation/opacity/scale/color overrides that beat keyframe animation), `impulse` (adds velocity to a live physics body), `feedback`, `playAudio` and `emit`. Overrides are snapshotted per scene and restored on navigation, like hidden-node state.

Scenes with `physics` settings run a **live 2D world** in the player (`src/physics/live.ts`): gravity, mass/restitution, circle/box collision with positional correction, kinematic drag bodies that keep a fling velocity on release and once-per-overlap collision events that dispatch `collide` interactions. Positions use runtime node-center coordinates; poses override node x/y for rendering and hit-testing. The static MP4/SVG routes keep using the pre-baked batched simulation (`simulatePhysics`), so rendered output stays deterministic.

`setNode` overrides and physics poses are applied in both Canvas and SVG stage renderers through `src/runtime/overrides.ts`; a `color` override restyles text `color` and, on solid-fill shape nodes (rect/ellipse/button), the `fill`, so state colors and heat maps work without keyframes. The player hit-tests against the overridden geometry, so interactive targets track moved nodes. The session viewer mounts the player paused and exposes restart/play-pause in the panel header; the canvas renderer draws stage space scaled to the backing store, so compositions render correctly at any display size. `.coenx4` containers can also be unpacked entirely in the browser (`src/container/browser.ts`, PK-ZIP + `DecompressionStream`, CRC-verified) — no node APIs on the playback path.

**DiveeOI integration.** The session side panel plays `.coenx4` files directly: `VideoPreviewPanel` routes them to `CoenxInteractivePanel`, which unpacks the container via the file endpoint and mounts the bundled runtime player. Completions of ``coenx_video_export``, ``coenx_video_pack`` and ``coenx_video_lesson`` auto-open a preview tab.

**Targeted Learning integration.** `coenx-video/learning` (`createInteractiveLesson`) builds grounded lessons from TL-shaped specs: an intro scene, one retry-on-wrong quiz scene per question with live score, `tl:answer:correct` / `tl:answer:wrong` / `tl:lesson:complete` emits and a graded results scene with replay; citations ride in `provenance`. The ``coenx_video_lesson`` tool is on the targeted-session allowlist and documented in the grounding system prompts. The e2e in `packages/coenx-video/test/world-demo.test.ts` drives clicks, hovers, drags, live physics and collision events in headless Chromium.

## Rust and resource policy

TypeScript owns authoring, validation, orchestration, control surfaces and interactive events. Rust is reserved for repeated, data-oriented simulation work. Physics is sent to the sidecar in a single batch and can fall back to TypeScript. Do not fork a process once per frame.

Render profiles cap the width/height/fps/frame/node counts, memory held by raster batches, native threads and concurrent standard renders. Use low profile for previews. Browser playback caps frame rate and device pixel ratio and pauses when the player is hidden. Optional segmentation/model workflows require user approval and must not start automatically.

## Agent skill discovery

The project-level skill mirror is stored in `.agents/skills/` and the bundled skill source is `packages/db/src/plugin/skill/bundled/coenx-video/index.ts`. Both currently contain 20 skills:

- `coenx-video` — production entry point and output routing.
- `coenx-video-accessibility` — accessible controls, focus and input behavior.
- `coenx-video-explainer-default`, `coenx-video-explainer-engaging`, `coenx-video-explainer-high-energy` — product/story formats.
- `coenx-video-fonts` and `coenx-video-typography` — bundled fonts, scripts and type hierarchy.
- `coenx-video-interactive` and `coenx-video-language` — Canvas/SVG playback and restricted authoring language.
- `coenx-video-learning` — grounded Targeted Learning lessons.
- `coenx-video-motion-broll`, `coenx-video-motion-design`, `coenx-video-svg-motion` — motion inserts, design systems and vector animation.
- `coenx-video-object-separation` — optional local foreground-extraction preparation.
- `coenx-video-physics` — live 2D/3D simulation constraints.
- `coenx-video-rendering` and `coenx-video-validation` — renderer selection, validation and delivery gates.
- `coenx-video-sound-design` — licensed SFX, music, voice and interactive cues.
- `coenx-video-storyboard` — scene/shot planning.
- `coenx-video-styles` — style library and compatibility mapping for 17 named looks.

The 16-family font library is stored in `packages/coenx-video/assets/fonts/` and is embedded into interactive exports. The bundled skill index also embeds the reviewed authoring-language example, style prompt library, style capability map and font resources. Keep the workspace mirror and bundled index synchronized.

## Tool registries and API inventory

There are currently **two active Coenx tool registration surfaces**. They serve different execution paths and must not be described as one interchangeable registry:

| Execution surface | Registration path | Registered tools |
|---|---|---|
| Session-runner built-ins | packages/db/src/location-layer.ts composes BuiltInTools.locationLayer from packages/db/src/tool/builtins.ts | `coenx_video_capabilities`, `coenx_video_validate`, `coenx_video_inspect`, `coenx_video_reference`, `coenx_video_preview`, `coenx_video_export`, `coenx_video_pack`, `coenx_video_validate_container`, `coenx_video_lesson` |
| Server agent registry | packages/server/src/tool/registry.ts manually initializes the corresponding Tool.Def values from packages/server/src/tool/coenx-video.ts and packages/server/src/tool/coenx-sandbox.ts; tests compare that active list with the exported COENX_TOOLS inventory | `coenx_video_capabilities`, `coenx_video_validate`, `coenx_video_export`, `coenx_video_pack`, `coenx_video_lesson`, `coenx_video_make_audio`, `coenx_video_check_frame`, `coenx_video_check_video`, `coenx_video_check_audio`, `coenx_video_verify`, `coenx_sandbox_exec` |

The surfaces share five names (capabilities, validate, export, pack, lesson) but use separate implementations and schemas. inspect, reference, preview and validate_container are session-runner-only. make_audio, check_frame, check_video, check_audio and verify are server-agent-only. Tool descriptions and skills must only direct an agent to tools available in its execution surface.

The server runtime registry remains an explicit manual Tool.init list. COENX_TOOLS is the canonical expected server-agent inventory used by the metadata generator; a drift test compares its IDs with the active Tool.init list. Adding/removing a server Coenx tool must update the Tool.define source, COENX_TOOLS inventory and runtime registration in one change. The direct runtime import of the aggregate array was tested and reverted because its module graph stalled during initialization. The DB built-in layer and server registry are both active but remain separate execution surfaces; do not delete or merge either surface based only on their overlapping names. `coenx_sandbox_exec` is server-agent-only and is not a replacement for ordinary shell, read, write, edit, or FileApi tools.

The server API metadata is generated from the active server tool definitions and their parameter schemas:
- docs/coenx-api-schema-manifest.json contains the JSON Schema contract and a stable SHA-256 signature for every server Coenx tool.
- docs/coenx-api-lsp-manifest.json contains completion, hover, and signature-help metadata derived from those same IDs, descriptions, and schemas. It is the metadata input contract for Coenx language tooling; it does not claim that the LSP server is already implemented.
- docs/coenx-video-api-reference.generated.md is the generated readable API reference.
- docs/coenx-api-usage-examples.generated.md contains non-executable request templates derived from the exact required properties and schema hashes.

Regenerate all four from the server package with bun script/coenx-api-manifest.ts; use bun script/coenx-api-manifest.ts --check in CI and before closing a schema/docs change. The generator checks COENX_TOOLS IDs against Tool.define source declarations and fails closed when a tool ID, description, or parameter schema cannot be resolved. The inventory drift test separately proves that the manual runtime Tool.init list matches COENX_TOOLS.

## Generated server API reference

The server-agent tool contract is published in the generated docs/coenx-video-api-reference.generated.md. Its machine-readable contracts are docs/coenx-api-schema-manifest.json and docs/coenx-api-lsp-manifest.json. Non-executable parameter templates are generated in docs/coenx-api-usage-examples.generated.md; each template carries the matching schema SHA-256 and includes only required fields. These files are generated from the canonical server tool definitions; do not edit generated metadata by hand.

## Capability source of truth

`packages/coenx-video/src/capabilities.ts` is the code-backed feature matrix (`schemaVersion: 1`, composition version 1). It currently declares four available CPU renderers: `static-svg`, `native-cairo`, `interactive-canvas` and `interactive-svg`. Feature support is expressed as `supported`, `partial` or `unsupported` per renderer.

Important current limits:

- 3D is available through deterministic CPU software projection, including perspective camera, lighting, flat/smooth shading, morph targets and physics. It is not GPU 3D.
- GPU 3D is `planned` and the `gpu-3d` feature is `unsupported` on every current renderer.
- `filter-effects` is partial on interactive Canvas when the browser lacks the required filter support.
- Interactive SVG does not support video nodes.
- CML authoring does not expose `mesh3d`; structured JSON/TypeScript composition authoring does.

The current type model does not provide the full `supported` / `experimental` / `deferred` / `unavailable` lifecycle requested by the canvas-first plan. Renderer records currently use `available`; feature records use `supported` / `partial` / `unsupported`; GPU 3D is separately marked `planned`. Do not infer that a planned or unsupported feature is available from a renderer's `available` status.

## Tool and documentation reconciliation rules

1. Treat `COENX_VIDEO_CAPABILITIES` as the feature-support source of truth; do not restate capabilities in prompts without linking to the relevant matrix entries.
2. Treat each live registration surface as a separate API contract. Qualify tool names by surface when schemas differ.
3. Keep server-agent tool IDs sourced from COENX_TOOLS; derive each description and parameter schema from its Tool.define declaration. Keep the DB session-runner inventory separate.
4. Keep the 20 project skill mirrors synchronized with `COENX_VIDEO_SKILLS`; update both in the same change when adding/removing a skill.
5. Update this inventory, tool descriptions, skill guidance, examples and any LSP metadata in the same change as a registry/schema/capability change.
6. Run packages/server/test/tool/coenx-video-inventory.test.ts and packages/server/test/tool/coenx-api-manifest.test.ts. They check the COENX_TOOLS inventory against the active registry, the separate DB registry, workspace/bundled skill mirrors, stale surface-specific instructions, generated schema signatures, LSP metadata and readable API-reference output.

## External research and licenses

The source snapshots and all 17 complete style prompts are archived under `docs/research/motion-graphics/`. Barty-Bart's repository is cloned under `third_party/motion-graphics/` at a pinned commit and retains its MIT LICENSE. Fonts, icons, sounds and music have additional source-specific licenses and credit files; do not assume the entire media directory inherits MIT. Awesome Claude's page explicitly permits reuse of its prompt templates; its prompt archive retains attribution and the source update date instead of inventing an SPDX license.

See `docs/research/motion-graphics/README.md` for the archive inventory, exact source revision, license notes and offline page instructions.

## Source authoring language

Agent-authored compositions can use three source files with the same basename: .cml for stage/scenes/nodes, .css for a deliberately bounded visual style subset, and .js for a JavaScript-object-literal event module. The compiler maps these into the shared VideoComposition model.

The format entry point is compileCmlProject from @diveeoi/coenx-video/format. It rejects unsupported tags/selectors/properties and executable JavaScript. The script file accepts initial state, event triggers, conditional expression trees and validated actions; it is not a general JavaScript runtime. This keeps generated lesson source deterministic and prevents arbitrary generated-code execution. See the built-in coenx-video-language skill's references/authoring-language.md resource and its knowledge-check example.

CML v1 currently exposes rect, ellipse, line, text, image, button, input and select nodes. The lower-level JSON/TypeScript composition API additionally supports inline and reusable PathNode geometry (moveTo, lineTo, quadraticTo, cubicTo and close), scene-level path definitions, reusable node-local clip paths with nonzero/evenodd fill rules, and linear/radial GradientPaint values on rectangles, ellipses, buttons and paths. These features are not yet exposed as CML literals. The lower-level API also supports mesh3d, which is not exposed by the CML compiler. Never promise arbitrary SVG filters, masks, arbitrary CSS or arbitrary JavaScript in CML v1.

## Bundled typography

The package bundles 16 font families and 28 WOFF2 files: Geist, Geist Mono, Space Grotesk, Space Mono, Manrope, DM Sans, DM Mono, Fraunces, Bricolage Grotesque, IBM Plex Sans, JetBrains Mono, Bebas Neue, Cairo, Tajawal, Amiri and Noto Sans Arabic. Font metadata and family-specific SIL Open Font License notices live under packages/coenx-video/assets/fonts/.

The browser player embeds WOFF2 data in local @font-face declarations. The MP4 renderer writes only the selected fonts to a temporary Fontconfig directory. Neither output uses Inter or requires remote font requests or host-installed fonts. Arabic families include dedicated Arabic and Latin font subsets.

## Built-in DiveeOI skills

The 20 Coenx skills are registered in packages/db/src/plugin/skill/bundled/coenx-video/index.ts and spread into the existing built-in skill catalogue. They include the source-language guide, interactive Canvas and SVG motion guides, animation, typography/fonts, accessibility, Targeted Learning, physics, storyboarding, validation, renderer/capability workflow, and the adapted visual-style/explainer/B-roll/object-separation/sound-design guidance. Font binaries, license notices, the full style-prompt library, capability map, authoring reference and example project are embedded as built-in skill resources.

## Native renderer milestone

The package includes a Rust/Cairo frame rasterizer using Pango/PangoCairo for complex-script text shaping. Its line protocol accepts render_frame requests and writes PNG files. TypeScript evaluates keyframes and 3D mesh lighting, tessellates projected faces into ordered polygon primitives, prepares local image assets, and sends frames through one persistent Rust process. Rust owns per-frame drawing, image placement/cropping, rectangle/ellipse/path fills, linear/radial gradient paints, quadratic/cubic path curves, fill rules, reusable path geometry resolved by TypeScript, node-local clipping, transforms, z-order and composition. Path commands, path resources and clip geometry share the same validated model across Canvas, interactive SVG, standard SVG export and native Cairo. ImageMagick is only used to decode unsupported source formats into bounded PNGs once per unique asset; FFmpeg receives the PNG frame stream, mixes the audio graph and encodes the MP4, which is verified with FFprobe. Select it with renderer: "native" or --renderer native. The default SVG/ImageMagick path remains available for broader node compatibility.

The current 3D path is CPU perspective projection over triangle meshes. It supports flat/smooth shading, ambient/directional/point lights, diffuse/specular material response, morph targets, animated 3D position/rotation/scale/morph weights, and 3D physics with gravity, AABB/sphere collision, friction, restitution, angular velocity, substeps and optional world bounds. Scene entrance transitions include fade, slide, zoom, wipe and flip-3D. The same animation and physics evaluation is used by Canvas, SVG, standard SVG/ImageMagick export and native Cairo export.

This remains a lightweight software 3D layer, not a GPU-accelerated renderer or a full PBR renderer. The planned 3D work is deliberately deferred behind the shared 2D renderer and AI authoring/tool contracts: a browser Three.js/WebGL2 backend (with WebGPU as an optional capability) and a native Rust/wgpu backend will consume the same compiled scene model, while the existing deterministic CPU renderer remains a supported fallback for headless, unsupported, low-memory or device-loss cases. React Three Fiber is not required by the current browser runtime; an adapter can be added for a React host if one exists. The current path does not yet load glTF, animate skeletons/skins, solve joints/constraints, use rotation-aware collision shapes, produce shadow maps or perform environment/texture mapping. Smooth shading is approximated with tessellated triangles. Native Cairo now composites local image assets, vector paths, reusable clip paths and gradient fills as well as mesh polygons and scene transforms/clips; select controls remain unsupported on the native MP4 route. Alpha/luminance masks, filter graphs and complete node parity are not yet implemented. The interactive player offers Canvas and SVG stage renderers; Canvas remains default and SVG creates inspectable vector DOM nodes with accessible HTML control overlays. The browser runtime exposes state changes through onStateChange, emitted application events through onEvent and bubbling coenx:event DOM events, and preserves hidden-node state per scene. Timer interactions evaluate their optional condition before consuming the timer.

## Renderer strategy

ImageMagick remains the compatibility rasterizer on the default export route. A pinned Q8 Linux runtime can be installed for release packaging with `bun run vendor:imagemagick`; the installer verifies the official SHA-256 and checks SVG, Pango/RaQM text delegates and shared-library availability. The resolver prefers an explicit `COENX_VIDEO_MAGICK`, then the packaged `bin/magick`, then the system executable. The tested portable GNU/Linux archives still depend on host glibc and `libgomp`, so they are not fully self-contained. The upstream default security policy is permissive; apply a deployment-specific restrictive policy and resource limits before processing untrusted project assets. ImageMagick is not a 3D renderer. For a richer native 2D pipeline, benchmark Skia before committing: it exposes vector paths, effects/shaders, codecs, SVG, text layout/shaping and optional GPU backends, but introduces a significantly heavier native dependency and packaging matrix. Keep Cairo/Pango as the current native baseline until quality, throughput, memory and distribution measurements justify a switch. The future interactive 3D scene graph should be a separate Three.js integration; do not overload the current CPU projection layer or claim the R3F/Three.js port exists yet.

## Current implementation findings — 2026-12-04

The current source/evidence assessment is in [`research/FEATURE_STATUS_2026-12-04.md`](research/FEATURE_STATUS_2026-12-04.md#coenx-video). Important qualifications:

- The fresh 44-body physics test measured a **0.0629 ms/step median** across five runs after warm-up. This is simulation-only; it does not measure player frame time, full export throughput, FFmpeg encoding, or complete user-visible latency.
- The older `0.0537 → 0.0392 ms/step` low-end result is historical and should not be compared directly with the fresh test without matched hardware and conditions.
- In the packaged-binary fallback, the resolved render directory can differ from the directory served by the session file endpoint. Verify the final path from the browser/session, not only the renderer's success result.
- ``coenx_video_lesson`` currently follows generic CML packing rather than an independently grounded lesson-builder flow. Presence of `bookId`/`passageId` fields alone does not verify them against the retrieval result.
- Descriptions for ``coenx_video_preview`` and ``coenx_video_reference`` must not be treated as evidence of registration; they were not present in the inspected canonical registry.

Full metrics still needed: render/export throughput, frame p50/p95, asset decode cost, peak memory, renderer parity, audio quality, input latency, and device coverage.

## Session sandbox execution

The server-agent registry exposes a dedicated ``coenx_sandbox_exec`` tool. It is deliberately separate from the ordinary `shell`, read/edit/write tools and FileApi: ordinary filesystem operations remain path-based and unchanged, while Coenx sandbox outputs are retrieved through the session artifact catalog by opaque ID.

The execution contract is:

| Virtual mount | Access                           | Purpose                                                       |
| ------------- | -------------------------------- | ------------------------------------------------------------- |
| `/workspace`  | Read-only                        | Active local project tree                                     |
| `/inputs`     | Read-only                        | Session attachments explicitly stored in the artifact catalog |
| `/docs`       | Read-only                        | Internal Coenx documentation                                  |
| `/artifacts`  | Read/write, 64 MiB tmpfs         | Generated output before catalog registration                  |
| `/tmp`        | Read/write, private 32 MiB tmpfs | Per-command scratch space                                     |

The sandbox creates user, mount, PID, IPC, UTS and network namespaces, drops capabilities, hides the host home and device tree, and exposes no host network. Workspace, attachment and documentation mounts are read-only. Artifact output is exported over a dedicated pipe, path-validated, and then committed as immutable session artifacts. Symlinks and special files are rejected. The tool never returns a host path.

Runtime limits are a 30 second default wall timeout (120 seconds maximum), 1 GiB virtual address space, 120 CPU seconds, 256 open file descriptors, a 64 MiB file-size limit, 64 MiB output per call and 128 files per call. The artifact catalog separately enforces 256 MiB per file and 1 GiB per session. A separate PID-count ceiling is not currently enforced; process-count limiting remains a sandbox-hardening item. Bubblewrap and prlimit are required. Missing binaries, failed namespace creation, or failed mount setup reject execution; no host-shell or plain-cwd fallback is allowed.

The runtime implementation is in `packages/server/src/tool/coenx-sandbox-runtime.ts`; the server agent tool and artifact catalog bridge are in `packages/server/src/tool/coenx-sandbox.ts`. Regression coverage is in `packages/server/test/tool/coenx-sandbox-runtime.test.ts` and `coenx-sandbox-output.test.ts`.
