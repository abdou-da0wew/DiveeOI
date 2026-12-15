# Coenx Canvas-First Interactive Simulation Engine

## Architecture, correctness, verification, repair, and migration plan

**Document type:** Approved implementation plan.  
**Prepared:** 2026-12-10  
**Review updated:** 2026-12-12  
**Repository inspected:** `/home/ababado/DiveeOI-ai-learning-update`  
**Observed branch:** `task/voice-browser-e2e`  
**Primary package:** `packages/coenx-video` (`@diveeoi/coenx-video`)  
**Review state:** S01–S20 APPROVED by the user on 2026-12-12  
**Implementation state:** AUTHORIZED; Phase 0 baseline/reconciliation is active

---

# 0. How this review works

This is deliberately a decision document, not a task list that an agent can start executing because it has found a heading called “implementation.” Coenx has several working subsystems, an existing roadmap, and unrelated changes in the current worktree. Replacing architecture without agreeing on the product contract first would create another half-integrated renderer and another set of stale instructions.

## 0.1 Mandatory review rule

This document separates architectural approval from implementation authorization. Review is sequential, but you may send several section responses together when you have read them. I will record each explicit decision, explain unresolved technical choices, revise the plan, and then present only the next unresolved section.

For each section:

1. I explain the intent, proposed contract, reasons, alternatives, resource impact, and acceptance criteria.
2. You approve it, request changes, or ask for clarification.
3. I update the decision ledger with the exact result and any conditions.
4. We do not silently treat an ambiguous answer as approval.

**Implementation authorization was explicitly granted on 2026-12-12 after the user approved S01–S20.** Work proceeds in the approved dependency order. The plan and hierarchical execution TODO are maintained in the repository. No task is marked complete without verifiable evidence, and unrelated worktree changes must be preserved.

## 0.2 Decisions this document does not silently make

The document includes recommended defaults so that the review is concrete. Those defaults are proposals until approved. The review also explicitly controls what is placed in a public `.coenx4` package versus what stays in private verification records. The package must not expose more internal implementation detail than its loader needs.

## 0.3 Scope of this document

This plan covers the composition model, CML authoring, rendering, interactive player, physics, custom components, AI authoring workflow, validation, automated repair, `.coenx4` packaging, MP4 export, app/server integration, accessibility, security, tests, benchmarks, and release gates. It does not redesign DiveeOI as a whole or replace the separate Targeted Learning product. It does define the Coenx contracts that those systems must call correctly.

---

# 1. Investigation findings: where Coenx actually is today

This section records the baseline that the proposal is based on. These are observations from the repository, not assumptions from its marketing text.

## 1.1 Current product shape

Coenx is a code-authored composition engine with two output contracts:

- **MP4:** a conventional passive video assembled frame by frame and encoded with FFmpeg. It cannot preserve live click, drag, branching, or physics interaction after export.
- **`.coenx4`:** a packaged interactive browser project containing a manifest, composition data, bundled player shell/runtime, and embedded project assets. The HTML file is a host shell. The actual visual stage is rendered by the player runtime.

These two outputs should remain distinct. An MP4 is not made interactive by placing controls over it; an interactive project is not an MP4 with a different extension.

## 1.2 What is already real and working

The package already contains:

- A serializable version-1 composition model with scenes, nodes, keyframes, timeline events, interaction ASTs, audio, local assets, and educational provenance.
- A restricted CML/CSS/JS-like authoring compiler. Its script format is declarative data compiled to a validated expression/action AST, not arbitrary JavaScript execution.
- A browser Canvas renderer and a separate browser SVG renderer. The interactive player defaults to Canvas unless the caller explicitly requests SVG.
- A runtime interaction engine with finite state, condition evaluation, scene navigation, click/hover/drag/collision/timer events, node overrides, audio triggers, and custom event emission.
- A live 2D physics implementation with gravity, mass, restitution, click impulses, kinematic dragging, fling velocity, and collision events.
- A separate precomputed 3D physics path and a software 3D projection renderer.
- Static MP4 paths using SVG/ImageMagick and a Rust/Cairo/Pango native frame path, followed by FFmpeg encoding.
- `.coenx4` packing and browser-side unpacking.
- Capability declarations, a renderer planner, model validators, fonts, effects, paths, masks, and paint resources.
- A session viewer that reads `.coenx4`, unpacks it in the browser, mounts the runtime, and provides play/pause/restart controls.

This is a meaningful foundation. The plan should strengthen it, not start a parallel engine or invent another composition format.

## 1.3 Current gaps that directly affect the requested end state

### A. The visual stage is not fully Canvas-drawn today

`mountInteractivePlayer()` creates a Canvas stage by default, but `InteractiveControls` also creates visible HTML `<button>`, `<input>`, and `<select>` elements above it. Those controls are real DOM elements, not pixels rendered by the scene Canvas. The existing interactive skill explicitly recommends the DOM overlay for accessible controls. This conflicts with a strict interpretation of “everything visible inside one Canvas.”

The proposed direction is to paint all scene visuals and control appearances into the Canvas, while retaining non-visual semantic/focus/input bridges where browsers require them. That choice needs explicit approval because text entry and accessibility have real platform constraints.

### B. The live 2D physics engine is a small custom solver

`src/physics/live.ts` currently provides a useful world interaction layer, but it is not a general rigid-body engine. It integrates gravity and velocity, uses simple circle/AABB overlap tests, resolves penetration and normal impulses, and does an all-pairs collision pass. It does not expose a complete set of joints, torque/angular inertia, frictional contact solving, broadphase acceleration, continuous collision detection, motors, or a full contact solver.

The current 2D implementation is also duplicated in separate forms:

1. live interactive TypeScript physics (`physics/live.ts`);
2. batched TypeScript fallback physics (`physics/world.ts`);
3. a Rust native batch solver (`native/coenx-video-native/src/main.rs`).

These separate implementations can drift. In addition, the interactive player caps physics catch-up steps per rendered update. When more steps are owed than the cap, elapsed simulation steps can be discarded rather than recovered. That must become an explicit overload policy, not silent time loss.

### C. The current 3D simulation is not a live general-purpose world

The 3D path precomputes motion for the scene and reads poses by frame. Its supported collider/response model is much narrower than a full 3D rigid-body engine. The renderer uses CPU software projection; a GPU renderer, full PBR, shadow maps, skeletal animation, and glTF are not current capabilities.

### D. Structural validation is not proof that the experience works

The current validator checks many valuable structural constraints, but a valid composition can still have broken interactions, poor timing, incorrect content, failed media, clipped visuals, impossible physics, or poor layout. The package tests cover many runtime features, but there is no complete server-agent-to-packed-file-to-app integration gate.

There is also a concrete verification issue: the current `.coenx4` branch in `coenx_video_verify` can treat a returned validation object as success without checking its internal `ok` field. A validator that returns `{ ok: false, ... }` without throwing can therefore be reported as verified. This must be fixed before relying on that tool as a release gate.

### E. The agent-facing workflow is not yet a closed quality loop

The registered server registry currently exposes ten Coenx tools: capabilities, validate, export, pack, lesson, make-audio, check-frame, check-video, check-audio, and verify. Older skill/reference material mentions preview/reference/inspect operations that do not match the current registered set. The server export schema also does not expose every option described in some documentation, and the renderer planner is not the final authority for all export decisions.

The package has a structured interactive lesson builder, but the registered lesson tool currently follows the generic CML pack path with a source check rather than using the complete structured lesson builder. The session viewer currently receives Coenx events but its `onEvent` handler is effectively a no-op. These integration paths need canonical contracts and tests.

### F. Packaging and app delivery need end-to-end evidence

The viewer loads `.coenx4` through the application file endpoint and mounts the browser runtime. This is useful integration, but the actual agent-to-server-tool-to-file-endpoint-to-session-viewer chain is not covered by a dedicated Coenx app/server E2E suite. The packaged server's Coenx native-renderer provisioning also needs a real build-and-run test, rather than an assumption based on source-tree binaries.

## 1.4 Verification performed for this plan

On 2026-12-10, in the inspected worktree:

| Check | Result | What it establishes |
|---|---:|---|
| Coenx package `bun test` | 169 passed, 0 failed, 571 assertions, 23 files | Existing package-level test suite passes. |
| Native crate `cargo test --offline` | 16 passed, 0 failed | Existing Rust crate tests pass. |
| Coenx package typecheck | Passed (`tsgo --noEmit`, exit code 0) | Current package TypeScript types pass. |
| Actual packed `.coenx4` browser proof from the preceding investigation | Passed for a synthetic button/scene-change case | The packed player can load and execute a basic real interaction in Chrome. |

These are useful baseline results, but they do not prove that every agent-generated scene is correct, that every feature is supported by every renderer, or that the full app workflow is production-safe.

## 1.5 Worktree preservation rule

The repository already contains unrelated and Coenx-related modified/untracked files. The changes include native effects/rendering work, server tool work, an untracked lesson helper, and unrelated voice/app work. This plan must be added as a new document only. Do not reset, clean, reformat, overwrite, or otherwise “tidy” the existing worktree as part of planning. Before implementation begins, the active diffs must be re-read and ownership boundaries agreed.

---

# 2. Product vision and non-negotiable contracts

## 2.1 Proposed mission

Coenx should become a **Canvas-first interactive scene, motion, and simulation engine** that allows an AI agent to author complex visual experiences with editable objects, real interaction logic, physics-driven motion, timeline animation, audio, and custom components. The engine must compile the work into a known structure, execute it, verify it, and either repair safe defects or send precise failures back to the agent for a targeted rewrite.

The deliverable is not “an HTML page that happens to contain some buttons.” It is a portable, versioned interactive experience whose visible stage is rendered into a Canvas surface by Coenx's own runtime.

## 2.2 Two output contracts remain separate

| Output | Contract | Retains live interaction? | Main use |
|---|---|---:|---|
| `.coenx4` | Packaged Canvas-first interactive experience | Yes | Interactive explainers, simulations, lessons, manipulable demos, branching stories |
| `.mp4` | Standard encoded video | No | Playback anywhere, sharing, archival, passive explainers |

MP4 export may bake a deterministic, pre-authored event/input recording into the frames. It cannot preserve future viewer input. If a user must manipulate the scene while watching, the deliverable must be `.coenx4`.

## 2.3 “Correct” must have a precise meaning

The engine can enforce technical properties, but it cannot mathematically prove every artistic or factual claim. The final system must report separate dimensions:

- **Structural correctness:** the composition obeys the schema and references valid resources.
- **Runtime correctness:** the player mounts and executes without exceptions or unsupported feature loss.
- **Interaction correctness:** expected user actions produce the specified state transitions, events, and visible feedback.
- **Simulation correctness:** physics invariants and expected outcomes stay within defined tolerances for the declared model.
- **Rendering correctness:** required elements are present, visible, within bounds, and rendered by the required backend.
- **Audio/media correctness:** assets decode, timing is valid, required streams exist, and media is not silently omitted.
- **Content correctness:** factual/educational claims are grounded in supplied evidence and citations. Automated checks help, but cannot prove all semantic truth.
- **Visual quality:** composition, hierarchy, pacing, readability, and aesthetics. Some checks can be automated; final aesthetic judgment remains partly subjective.

A successful compile, an HTTP 200, or a completed export must never be represented as proof of every dimension.

## 2.4 Proposed final-state guarantee

Coenx should guarantee that an artifact labeled `VERIFIED` has passed the specific machine-checkable gates required by its declared feature set and target. It must not guarantee that all possible custom projects are perfect or that every unsupported feature can be emulated. Unsupported or unprovable requirements must be reported, not hidden.

---

# 3. S01 — Output contract and scope

**Proposed decision:** Make `.coenx4` the primary interactive output contract and retain MP4 as a separate passive export. Do not create a third output format for interactivity.

## What this means

`.coenx4` remains a versioned portable package. It contains the composition, runtime version requirements, embedded/project-local assets, optional deterministic physics/input recordings, custom component metadata, and verification manifest. The HTML shell is merely the bootstrap document. The actual scene is a Canvas-rendered runtime.

MP4 continues to use the shared scene/timeline definitions, but it produces a conventional encoded video with no live interaction.

## Why this is recommended

The existing two-output model is already present and is the right abstraction: one logical authored composition can have a live interactive execution or a baked video render. Replacing it would introduce migration cost without fixing the core problem. Keeping the output distinction explicit also prevents the agent from promising “interactive MP4” when that is not what the file format provides.

## Why not merge both into one output

A single output format would either require every normal video player to understand Coenx-specific runtime data, which they do not, or force the interactive experience to become a web application with an awkward `.mp4` label. Neither improves interoperability.

## How it should work

The compiler receives one versioned composition. The target selector chooses `interactive` or `mp4`. The interactive target packages the runtime and project state into `.coenx4`. The MP4 target replays a declared deterministic timeline/input script and encodes frames. The target is recorded in the manifest and checked against the required capabilities.

## Acceptance criteria

- The same approved composition can be packaged interactively and rendered as MP4 where all required features are supported by both paths.
- An interactive-only feature cannot silently disappear in MP4 mode.
- MP4 export reports any event that had to be pre-scripted or any live behavior it cannot preserve.
- The format and tool descriptions never call MP4 interactive.

## Review required

1. Do you approve `.coenx4` as the primary interactive artifact and MP4 as strictly passive?
2. Should an MP4 export be allowed only when all live behaviors have deterministic recorded inputs, or may some interactive features be explicitly omitted with a warning?

**Default:** approve the first statement; require explicit user/agent acknowledgement for any omitted behavior in the second.

---

# 4. S02 — Strict Canvas-first visual rendering

**Proposed decision:** Every visible pixel belonging to an interactive scene is rendered into one visible Canvas stage. No visible DOM scene nodes, visible HTML control overlays, or SVG-rendered interactive stage are allowed in the primary `.coenx4` player.

## What “Canvas-rendered” means

The player has one visible `<canvas>` for the scene. It draws:

- all scene backgrounds and layers;
- text, typography, vector shapes, paths, images, video frames/textures, gradients, masks, and effects;
- buttons, toggles, checkboxes, radio choices, sliders, select menus, progress indicators, and other control appearances;
- object outlines, selection states, focus indicators, drag handles, gizmos, and physics/debug overlays when enabled;
- particles, world objects, lighting results, transitions, and custom component visuals.

There is no visible HTML `<button>` or `<input>` placed over a scene object. There is no parallel visible SVG tree that changes the rendering semantics. The Canvas bitmap is the visual source of truth.

## Why this is recommended

It gives the runtime one coordinate system, one draw order, one transform model, and one hit-testing model. It also makes scene composition independent of the browser's DOM layout engine. Moving a node, changing its rotation, or applying a physics transform changes the same scene object that is rendered and hit-tested. The visual stage can be captured, tested, and exported consistently.

## Why not keep the current DOM overlays

The existing controls are accessible browser elements, which is valuable, but they make the actual visible scene a mix of Canvas and DOM. DOM controls can have browser-specific font metrics, stacking, clipping, transforms, focus styles, and layout behavior. That makes a “single Canvas” guarantee false. We should preserve their semantic functions without relying on them as the visible scene layer.

## Canvas backend strategy

“One Canvas” refers to the visible surface and shared scene contract, not a requirement to use only one graphics API. The agreed priority is:

1. **WebGL2: default accelerated renderer when available and healthy.** It owns the same one visible Canvas and is the preferred path for the normal supported device tier.
2. **Canvas 2D: guaranteed compatibility and low-resource fallback.** It must remain a complete enough renderer for the supported 2D baseline, including after WebGL2 is unavailable, blocked, or lost. A project may use it from the start on a low-powered device.
3. **WebGPU: second-priority optional backend.** It is explored after WebGL2 and the Canvas2D fallback are stable. It is capability-gated, never mandatory, and must not become a release blocker for ordinary 2D projects.

All backends consume the same backend-neutral scene/evaluation output and must preserve object transforms, hit testing, interaction state, and rendering semantics. Feature parity is tested. A renderer may not claim support for a feature unless it implements it or a deterministic supported fallback is explicitly declared. Runtime selection is capability- and performance-aware: WebGL2 is the normal default, not an unconditional choice on a device where it is slower or unstable.

## How implementation should work

- Replace the split Canvas/SVG interactive renderer selector with the Canvas-stage contract.
- Move visible button/input/select styling and painting into Canvas draw routines.
- Build one scene graph evaluated into immutable or pooled frame data, then draw that data.
- Use the same geometry/transform data for drawing, pointer hit testing, keyboard focus mapping, and physics pose updates.
- Use WebGL2 by default on capable devices, but probe context creation, precision, limits, and runtime stability before selecting it.
- Keep Canvas2D ready as a real fallback, not a placeholder. On context loss, preserve simulation state and move to Canvas2D without corrupting object state.
- Keep WebGPU behind a later capability path.
- Keep the player shell small: it creates the canvas, bootstraps the runtime, and provides host integration. It does not author visual scene nodes as HTML.

## Acceptance criteria

- The `.coenx4` player contains one visible scene Canvas.
- No visible DOM element is used to represent a visual scene node or control.
- Every visual node has a known Canvas draw path and declared capabilities.
- Automated browser tests can identify the Canvas stage and verify its pixels after actions.
- No SVG fallback can be selected silently for an interactive project.

## Review required

1. Do you approve one visible Canvas as the only visual scene surface?
2. Should WebGL2 be allowed as an internal backend while still drawing to that one Canvas?
3. Should WebGPU remain optional and capability-gated rather than required?

**Review outcome (2026-12-11): APPROVED.** One visible Canvas is the only visual scene surface; WebGL2 is the preferred/default accelerated backend when healthy; Canvas2D is the guaranteed fallback; WebGPU is optional and second priority.

---

# 5. S03 — Controls, keyboard input, accessibility, and text entry

**Proposed decision:** Paint all visible controls in Canvas, but keep semantic and text-input support through non-visual DOM/fallback elements. Do not reimplement an entire native text editor inside Canvas.

## Why this is a separate decision

A drawn button is just pixels unless the runtime gives it hit testing, focus, keyboard actions, labels, and state. A drawn text field is even more complicated: caret movement, copy/paste, selection, spellcheck, bidirectional text, undo/redo, platform shortcuts, and input-method editors are native browser/OS services. The HTML Standard explicitly recommends using native input/textarea/contenteditable for text editing rather than rebuilding all of those services inside Canvas.

## Proposed model

- **Default input path:** one lightweight input router receives pointer, touch, stylus, wheel, keyboard, and focus events and dispatches normalized events to the Canvas scene system. It must be event-driven, not a high-frequency polling loop.
- **Pointer interaction:** normalize screen coordinates into stage coordinates, hit-test the scene graph, and dispatch events to the same object IDs used by rendering and physics. Coalesce high-frequency `pointermove` updates to at most one update per render frame unless a declared interaction needs raw samples. `pointerdown`, `pointerup`, key transitions, and text composition events are not coalesced away.
- **Keyboard interaction:** a scene-level focus manager tracks a focused node and routes key events to the same interaction engine. Focus movement and activation have deterministic semantics.
- **Canvas-painted controls:** the visible appearance of buttons, selects, text fields, sliders, menus, and all hover/focus/pressed/disabled states is drawn by Coenx.
- **Semantic bridge:** create hidden/fallback semantic counterparts only where required for accessibility, browser focus, and assistive technology. These elements do not render the visible scene and do not become the default visible-control system.
- **Text input bridge:** create or activate the native transparent/visually hidden input only while a Canvas text field is being edited. It receives text, composition, clipboard, selection, undo, and IME events; Coenx paints the visible field, selection, and caret. The bridge is not permanently polling and must be cleaned up when editing ends.
- **Focus indicators:** draw focus rings and keyboard feedback in Canvas, while retaining the accessible focus state in the semantic bridge.
- **Resource policy:** register a bounded number of listeners at the player boundary, avoid per-node DOM listeners for decorative objects, avoid polling, and instrument event rate, coalescing, dispatch cost, and input-to-pixel latency.

## Why not render text editing entirely in Canvas

It would require reimplementing bidirectional editing, IME behavior, selection, caret movement, native shortcuts, clipboard semantics, spellcheck, and platform-specific text services. That creates a large accessibility and correctness project that does not improve the actual video/simulation scene. Canvas should own the visual presentation; the browser should continue to own text input primitives.

## Why not keep visible HTML controls

That would preserve native control rendering but violate the requested single Canvas visual output. The proposed hidden semantic/input bridge preserves the valuable platform behavior without making those elements the visible composition.

## Acceptance criteria

- Every focusable Canvas region has a semantic/focusable counterpart.
- Keyboard-only users can operate every supported interaction.
- Screen-reader labels and state changes are available.
- Arabic, RTL, mixed-direction input, IME composition, selection, copy/paste, and multiline text are tested.
- The text bridge cannot visually cover or become a second scene-rendering layer.
- Touch and stylus hit testing remain aligned with the Canvas stage.

## Review required

1. Do you approve Canvas-painted visible controls plus hidden semantic/focus bridges?
2. Do you approve native browser input bridges for actual text editing, with Canvas painting the visible field and caret?
3. Should an interactive composition be rejected if its controls cannot be given an accessible semantic mapping?

**Review outcome (2026-12-11): APPROVED.** Canvas owns all visible controls. A centralized, low-overhead event router is the default interaction path; semantic DOM counterparts and native text bridges are created only where needed for accessibility/focus/text editing. A project with required controls lacking accessible mappings is rejected.

---

# 6. S04 — Scene graph, movable objects, and custom components

**Proposed decision:** Evolve the current flat scene-node list into a versioned hierarchical scene graph with groups, reusable prefabs/components, transforms, constraints, and typed extension points.

## Current limitation

The current composition has a set of typed visual nodes in each scene. Nodes have transforms and animation properties, but there is no complete general-purpose parent/child transform hierarchy or reusable custom-component system. This makes complex objects harder to assemble and encourages the agent to simulate grouping manually.

## Proposed scene model

A scene should support:

- **Entities/nodes:** stable IDs, typed properties, local transforms, visibility, opacity, layer/order, bounds, and render metadata.
- **Groups/parents:** transform inheritance, nested groups, local coordinates, clipping/masking inheritance, and controlled child ordering.
- **Reusable prefabs/components:** one authored definition instantiated many times with per-instance parameters and stable internal IDs.
- **Constraints:** attach, align, follow, pin, look-at, distance, spring, path-follow, and layout constraints as explicit typed data.
- **Animation:** keyframes, curves, tracks, triggers, transitions, state machines, and physics-driven properties.
- **Interaction bindings:** typed triggers, conditions, actions, events, and state bindings.
- **Physics bindings:** bodies, collider shapes, joints, collision filters, and sensors attached to scene entities.
- **Custom components:** declared properties, input/output events, visual draw description, hit-test behavior, animation/physics hooks, and required capabilities.

## Why this is recommended

A complex object should be authorable as one component, not as a hundred unrelated rectangles with hand-maintained coordinates. Parent transforms also make object movement correct: moving a group moves its children consistently, including their rendered appearance and hit regions. Reusable components give the agent a way to generate consistent, maintainable scenes.

## Why not allow arbitrary custom code as the only extension system

Arbitrary scripts are difficult to validate, sandbox, replay deterministically, and repair. They can use wall-clock time, random sources, network access, filesystem APIs, or hidden side effects. That makes the engine unable to guarantee deterministic behavior. The default extension format must be declarative and typed.

## Custom behavior proposal

Start with a bounded, typed expression/action/constraint AST. **WASM is not required for the first release.** It is a possible future sandbox for third-party or unusually complex custom algorithms, not the normal way the agent writes scene logic.

The distinction matters:

- **Rust sidecar:** trusted Coenx engine code runs as a separate native process for operations such as heavy rendering or offline simulation. Process separation protects the main server from some crashes, but it does not safely sandbox arbitrary generated code. If untrusted extensions were loaded into that sidecar, they would inherit the sidecar process's operating-system permissions unless a second, carefully designed isolation boundary existed.
- **WASM module/runtime:** an extension is compiled to WebAssembly and executed by a runtime with a small list of explicitly provided host functions. The module cannot simply import arbitrary filesystem, network, process, or browser APIs. The host can limit memory and instruction fuel. This sandbox is useful for untrusted extensions, but it still needs a secure host API and resource limits.
- **Coenx AST:** ordinary agent-authored logic is parsed into a restricted, typed representation and interpreted by Coenx. This should be the default. No arbitrary JavaScript or generated native code is executed.

Therefore, the first release uses the AST only. Custom WASM modules are disabled until the base verifier, capability system, resource accounting, and extension trust policy are proven. The Rust sidecar remains trusted engine infrastructure, not an untrusted-code sandbox. A component that needs an unsupported capability must fail validation; the agent may rewrite it using supported features or request an explicit engine capability decision.

## Acceptance criteria

- Parent transforms and nested components work identically in Canvas rendering, hit testing, animation, physics, and MP4 baking.
- Prefabs can be instantiated many times without ID collisions.
- Custom component properties and events are schema-validated.
- A component cannot exceed declared compute, memory, or capability budgets.
- No arbitrary JavaScript is evaluated from `.coenx4` data.

## Review required

1. Do you want hierarchical groups and reusable components as first-class objects?
2. Do you want arbitrary behavior to be represented by a safe AST first, with sandboxed WASM as an advanced extension path?
3. Should custom WASM extensions be disallowed in the first release and added only after the base verifier exists?

**Review outcome (2026-12-11): APPROVED WITH CLARIFICATION.** Hierarchical groups/reusable components are first-class. Normal custom logic uses a bounded AST. Custom WASM extensions are excluded from the first release. WASM is a possible future sandbox runtime, not a substitute for the trusted Rust sidecar.

---

# 7. S05 — Physics scope and behavior contract

**Proposed decision:** Define “full physics” as a complete, bounded rigid-body simulation system for the declared Coenx 2D and 3D scene types, not a promise to implement every physical phenomenon in nature.

## Required 2D rigid-body features

- Dynamic, static, and kinematic bodies.
- Circle, box, capsule, convex polygon, segment/chain, and compound colliders where supported by the selected engine.
- Mass, density, linear/angular velocity, linear/angular damping, gravity scale, friction, restitution, and fixed rotation.
- Forces, impulses, torque, motors, and typed constraints/joints.
- Broadphase and narrow-phase collision detection.
- Contact manifolds, collision begin/end events, sensors/intersection events, collision filtering, and stable event ordering.
- Sleeping/waking, CCD/TOI for fast bodies, and query APIs such as raycast/shape cast.
- Dragging and pointer joints, not hand-set teleports for every drag frame.
- Physics debug draw and inspectable body state.

## Required 3D rigid-body features

- Dynamic/static/kinematic rigid bodies.
- Sphere, cuboid, capsule, cylinder/cone where supported, convex and compound shapes.
- Mass, density, linear/angular velocity, friction, restitution, damping, forces, impulses, torque, and constraints/joints.
- Contact/intersection events, collision groups, raycasts/shape queries, sleeping, and CCD where supported.
- A shared 3D physics contract for the software and accelerated render paths.

## What “full” does not mean by default

Soft bodies, cloth, ropes, fluid simulation, deformable terrain, destruction, granular materials, complex vehicle models, and high-end robotics solvers are separate feature families. They may be added through specialized systems later, but should not be implied by the rigid-body label. Rapier has some soft-body-related capabilities, but each would still require a Coenx authoring, rendering, verification, and performance contract.

## Why 2D first

Most motion graphics, interactive explainers, UI-like simulations, and learning demos are 2D. Coenx already has a 2D live world. Completing a reliable 2D contract first gives us the most immediate value and lets us verify the agent workflow before broadening 3D.

## Why 3D must still be planned now

The model already has `mesh3d` nodes and `physics3d` fields. If the new scene graph and physics contract ignore 3D, we will repeat the current split and need another migration later. The 3D scope should therefore be designed now but released after 2D correctness and parity gates.

## Acceptance criteria

- Every physics property has a defined unit, range, default, and serialization contract.
- Unsupported collider/joint combinations produce a structured validation error.
- High-speed bodies do not silently tunnel where CCD is declared required.
- Collision begin/end and sensor events are tested and deterministically ordered.
- The runtime can serialize/restore a world snapshot and replay its declared inputs.
- Physics diagnostics include step count, body count, contacts, solver time, dropped/over-budget state, and engine version.

## Review required

1. Do you approve a complete rigid-body 2D contract as the first milestone?
2. Should 3D be a designed-for-now but implemented-after-2D milestone?
3. Do you want soft bodies/cloth/fluids in the first scope, or keep them separate from the rigid-body core?

**Review outcome (2026-12-11): APPROVED.** First release targets bounded rigid-body 2D; 3D is designed into the model but implemented after 2D. Soft bodies, cloth, and fluids are explicitly out of scope.

---

# 8. S06 — Physics engine evaluation and selection

**Proposed decision:** Rapier is the first candidate to prototype. Box2D 3.1 is a mandatory short-spike comparator for 2D only; this does **not** mean shipping or maintaining two physics engines. Choose one production engine after measured comparison.

## Candidate A: Rapier

Rapier is written in Rust and provides 2D and 3D engines. Its documented features include rigid-body collisions and forces, joint constraints, sensors/contact events, snapshots, JavaScript bindings, and optional cross-platform determinism. Its JavaScript packages are WebAssembly-based. It also publishes deterministic variants that trade some optimization for cross-platform determinism.

**Why it fits Coenx:**

- Rust aligns with the existing native sidecar and the user's Rust-first engine direction.
- A shared 2D/3D family reduces conceptual and schema fragmentation.
- Official browser/WASM bindings make a browser runtime feasible.
- Snapshotting and determinism align with replay, seek, and verification requirements.
- Joints, sensors, contact events, and query APIs cover much of the missing current feature set.

**Risks:**

- WASM startup and package size must be measured.
- Deterministic builds may be slower than optimized/SIMD builds.
- A Rust native build and browser WASM build may not be bit-identical merely because they share upstream source; the actual runtime pairing must be tested.
- The Coenx node/collider mapping, event system, and snapshots still need a maintained adapter.
- Rapier is not a universal fluid/deformable-world engine.

## Candidate B: Box2D 3.1

Box2D 3.1 is a mature 2D rigid-body engine with bodies, shapes, contacts, joints, events, friction/restitution, sensors, and continuous collision support. Its documentation recommends fixed stepping and discusses cross-platform determinism. It is a strong 2D alternative.

**Why it is attractive:**

- Deep, mature 2D simulation focus.
- Good contact/joint and CCD features.
- Explicit attention to deterministic ordering and reproducibility.

**Why it may not be the final choice:**

- It does not provide the same unified 2D+3D engine family as Rapier.
- Its primary API is C; a Coenx web deployment needs an Emscripten/WASM integration strategy and a maintained binding.
- A separate 3D engine would add another physics contract and another compatibility problem.

## Candidate C: retain/upgrade the custom solver

This is not recommended as the long-term engine. It is small and easy to control, and it may remain useful for very simple visual motion or a minimal fallback. However, implementing a high-quality rigid-body solver, constraints, contact manifolds, CCD, broadphase, 3D joints, sensors, and stable snapshots ourselves would consume a large amount of engineering time and produce more correctness risk than adopting a mature engine.

## Required prototype before final selection

Create a branch-local spike, not a production migration, with the same scene fixture implemented in:

1. current Coenx physics;
2. Rapier 2D deterministic WASM;
3. Box2D 3.1 WASM for 2D;
4. Rapier 3D deterministic WASM for the 3D sample.

Measure:

- cold initialization time and WASM bytes;
- steady-state simulation p50/p95/p99 for 10, 50, 100, 250, and 500 bodies;
- collision-heavy and joint-heavy scenes;
- memory use and snapshot size;
- browser, Bun, and packaged-binary compatibility;
- identical replay hashes across supported browsers/OS/architectures;
- native-vs-WASM behavior if both are used;
- license, release cadence, dependency health, and supported platforms.

## Proposed architecture if Rapier wins

Use Rapier deterministic WASM as the single simulation implementation where possible, loaded through the same versioned JS/WASM package in browser and Bun. That is preferable to maintaining a separate custom live TypeScript solver and separate Rust batch solver. If the WASM route fails measured performance or packaging requirements, a native Rust adapter using the same pinned Rapier crate may be used, but it must pass cross-runtime parity tests before being considered equivalent.

Do not enable the faster non-deterministic/SIMD build by default for artifacts that require reproducibility. It may be exposed as an explicitly weaker-performance/portability mode only after test evidence.

## Production selection rule

Box2D is included because it is a credible independent 2D baseline. Comparing it against Rapier prevents us from choosing Rapier solely because the wider system is already Rust-oriented. The comparison is limited to the prototype phase. After the measurements, Coenx chooses one production physics adapter; it does not keep both engines active by default. Maintaining two engines would double schema mapping, bug triage, determinism testing, bundle size, and agent capability complexity for little benefit.

My engineering choice is therefore: **benchmark Box2D, prefer Rapier if it passes the resource and determinism gates, and do not ship Box2D as a second runtime backend unless the evidence shows a real advantage that cannot be achieved with Rapier.**

## Acceptance criteria

- Engine decision is based on recorded benchmark and compatibility results, not familiarity or hype.
- A single canonical Coenx physics adapter exists.
- Browser and export paths pass the same input/replay fixtures within the agreed deterministic contract.
- The chosen physics package/version/build flavor is pinned in private build/verification records, not exposed as unnecessary public implementation metadata.

## Review required

1. Do you approve Rapier as the first candidate to prototype, not yet the final choice?
2. Do you require the same WASM simulation binary to be used in browser playback and MP4 baking if benchmarks permit?
3. Should Box2D remain a mandatory benchmark comparator for 2D before committing?

**Review outcome (2026-12-11): APPROVED WITH ENGINEERING CHOICE RECORDED.** Rapier is the first prototype candidate; the same deterministic WASM build should be shared by browser playback and MP4 baking if it meets measured performance and packaging requirements; Box2D 3.1 is required only as a temporary 2D benchmark comparator. Coenx will not maintain two production physics engines by default.

---

# 9. S07 — Fixed timestep, determinism, rewind, and MP4 replay

**Proposed decision:** The physics world advances only on fixed simulation ticks. Rendering may run at a different frame rate and interpolate display poses, but it cannot alter the simulation timestep.

## Proposed time model

- Physics tick rate: start with 60 Hz; test 120 Hz/substeps for scenes whose declared stability requirements need it.
- Rendering: independently capped at the display/device budget, normally 30 or 60 FPS.
- A time accumulator converts elapsed wall time into a bounded number of fixed physics ticks.
- Render interpolation uses previous/current physics snapshots and never writes interpolated values back into the authoritative world.
- Inputs are timestamped and quantized to a declared simulation tick in deterministic mode.
- Randomness uses a stored seed and deterministic PRNG, never ambient `Math.random()` in verified simulation logic.
- Physics object creation/destruction and collision event order use stable IDs and stable ordering.

## Overload policy

Smoothness and correctness are both requirements. Coenx must not make the interface feel frozen just to preserve every simulation tick, but it must not silently discard simulation time either. If the device cannot catch up within its measured resource budget:

1. Keep the UI responsive and continue rendering at a reduced render rate/resolution if needed.
2. Preserve the authoritative fixed-step simulation sequence. The simulation may run slower than wall-clock time rather than skip required ticks.
3. Reduce or pause non-authoritative work first: particles, expensive blur/shadow effects, offscreen decorative layers, thumbnail generation, and nonessential debug overlays.
4. If the simulation still cannot meet its declared service level, expose an overload state, pause or slow the simulation, and report that real-time performance is not being met.
5. Any deliberate dropped-time mode must be explicitly marked non-deterministic/non-verified for the affected segment.

No silent time skipping is permitted for a project that claims verified simulation correctness.

## Deterministic recording and seeking

A verified interactive project should be replayable from:

- initial composition/state hash;
- physics engine/version/build;
- world settings and tick rate;
- deterministic random seed;
- ordered input/action/event log;
- periodic physics snapshots or checkpoints;
- custom component/ABI versions.

Seeking should restore a checkpoint and replay the input log to the target tick. It must not pretend that re-running a live user interaction from wall-clock time will reproduce the same result.

## MP4 export

Every agent-authored project creates a deterministic **default input stack**: a versioned sequence of planned inputs, triggers, values, and expected outcomes derived from its storyboard and interaction contract. This is the default physics/input script for testing and MP4 baking.

A real viewer's live actions are recorded only when the user/session explicitly enters a recording or assessment mode with an appropriate retention policy. The engine must not silently record every student's raw input as a permanent replay. To bake a specific interactive session into MP4, the user must select an authorized recorded event stream or ask the agent to synthesize a deterministic input track. An unrecorded live branch cannot be guessed during export.

## Why this is recommended

Fixed steps prevent simulation behavior from depending on monitor refresh rate, dropped render frames, or transient UI load. Deterministic input logging makes a bug reproducible and lets the verification system compare actual state against expected state. The fixed-timestep literature also highlights the “spiral of death”: an overloaded simulation can fall further behind as it tries to catch up, so a bounded, visible overload policy is essential.

## Acceptance criteria

- Same initial state + same ordered input log + same engine build yields the agreed replay result.
- 30 FPS and 60 FPS rendering do not alter the authoritative physics tick sequence.
- The overload policy is observable and tested.
- MP4 export is reproducible from its input recording.
- Pause/resume/seek/snapshot/restore are tested against golden state hashes.

## Review required

1. Do you approve 60 Hz as the initial physics tick rate, with a tested option for higher substeps?
2. Do you approve simulation-time preservation over “drop steps to keep the UI looking smooth”?
3. Must verified MP4 physics exports require a recorded deterministic input track?

**Review outcome (2026-12-11): APPROVED.** Start at 60 Hz, support tested substeps/higher rates where required, preserve simulation ticks rather than silently dropping them, and require a deterministic agent-defined input stack for verified MP4 physics exports. Live human input is not automatically retained without an explicit recording mode.

---

# 10. S08 — Rendering architecture and graphics parity

**Proposed decision:** Keep one scene/evaluation contract and explicit backend feature support. WebGL2 is the default accelerated interactive renderer when supported; Canvas2D is the guaranteed fallback for low-resource/unsupported devices. WebGPU is a later, optional optimization. MP4 may continue using static SVG/native Cairo until the shared parity suite proves a replacement.

## Responsibilities

- **Scene compiler:** turns authoring data into a validated, backend-neutral scene representation.
- **Scene evaluator:** resolves timeline, component state, constraints, and physics poses for a specific simulation/render tick.
- **Canvas renderer:** draws the interactive frame into the visible canvas.
- **GPU renderer:** optional accelerated implementation that targets the same visible Canvas and consumes the same scene representation.
- **MP4 renderer:** renders the exact target frame through the selected static backend and encoder.
- **Capability planner:** rejects impossible feature/backend combinations before rendering.

## Feature parity policy

The capability registry must be code-backed, versioned, and tested. A feature's status is one of:

- `supported`: implemented and tested for this backend;
- `partial`: only a declared subset is supported; cannot be used for a requirement marked mandatory;
- `unsupported`: cannot be selected for that composition.

A “fallback” must preserve semantics. If a feature cannot be preserved, the planner fails instead of stripping it. The renderer plan and the final verification manifest record the chosen backend and any permitted approximation.

## Why WebGL2 is the default and WebGPU is second priority

The agreed default is WebGL2 on a device where it is available, stable, and measurably beneficial. This gives Coenx GPU texture/shader/particle capacity without making WebGPU a compatibility requirement. Canvas2D is not removed: it is the fallback for lower-end devices, blocked contexts, GPU resets, and browsers with incompatible capabilities. WebGPU comes later because its advanced compute/3D features are not needed to deliver the first Canvas-first educational and simulation experiences. Its adoption must be driven by measured gains, not novelty.

## Performance implementation options

Performance and resource usage are first-class architecture constraints, not a final cleanup task. The implementation must profile CPU, GPU, memory, upload bandwidth, shader compilation, physics ticks, event rates, and input-to-pixel latency.

- Cache immutable paths, text layouts, glyph atlases, gradients, shader programs, static layers, and decoded media with explicit byte budgets and eviction.
- Separate static and dynamic layers to reduce redraw work.
- Use dirty-region redraw only when it is measurably more efficient than clearing/redrawing the full stage.
- Reuse offscreen surfaces, textures, and image bitmaps. Avoid per-frame allocation and avoid generating multiple full-resolution copies of the scene.
- Compile/link WebGL2 shader programs lazily and cache successful programs by a stable shader key. Shader compilation must not block basic package opening or Canvas2D fallback.
- Consider `OffscreenCanvas` and a Worker for rendering or simulation workloads after profiling; retain a main-thread fallback.
- Avoid per-frame JS/WASM boundary churn. Batch body creation, stepping, event reads, and snapshots.
- Never move all input handling off-thread if that makes latency or accessibility worse. Define a narrow message protocol between the UI thread and renderer/physics worker.
- A resource governor chooses render scale, max FPS, cache size, particle/effect budgets, and optional worker use based on measured device capability and runtime pressure.

## Acceptance criteria

- Backend capabilities are tested, not copied from documentation.
- Required composition features are rejected when the selected backend cannot render them.
- Canvas2D remains operational if GPU contexts fail, are blocked, or are lost.
- GPU acceleration does not alter physics state or event ordering.
- Render backend/version is included in the verification record.

## Review required

1. Do you approve a backend-neutral scene evaluator feeding a Canvas-only interactive player?
2. Should MP4 keep SVG/native Cairo as its current path until the common parity suite is strong enough to change it?
3. Do you approve OffscreenCanvas/Workers as an optional optimization after profiling, not as a mandatory architecture dependency?

**Review outcome (2026-12-11): APPROVED WITH PRIORITY CHANGE.** WebGL2 is the preferred/default backend on capable devices; Canvas2D is a complete compatibility fallback; WebGPU is the second-priority optional backend. Optimization, resource budgeting, context-loss recovery, and parity are required from the start. MP4 retains SVG/native Cairo until parity evidence supports change.

---

# 11. S09 — Authoring language, typed behavior, and extension compatibility

**Proposed decision:** Keep CML as the declarative scene/layout/asset format and add a TypeScript-inspired, statically checked Coenx scripting surface for logic. Do not execute arbitrary TypeScript/JavaScript. The script surface should feel familiar to TypeScript-trained agents while compiling into a restricted typed AST/bytecode that Coenx owns.

## Authoring experience

The agent should author high-level scene intent, not manually calculate every low-level coordinate or physics state. The authoring layer should provide:

- scene and group definitions;
- reusable prefabs and component instances;
- typed node properties and custom property schemas;
- transforms, constraints, timelines, curves, and transitions;
- input bindings, state, events, conditions, and typed actions;
- physics body/collider/joint definitions;
- materials, paints, filters, particles, and media assets;
- capability requirements and deterministic replay settings.

The compiler can then lower this into the versioned composition graph. CML syntax must have a formal grammar and examples. If a feature is not exposed in CML, the agent must use the supported structured API, not invent syntax.

## Safe execution model and TypeScript-like authoring

Use a `.coenx.ts`-style authoring surface with familiar TypeScript syntax, type annotations, declarations, functions, loops, conditions, and Coenx built-in APIs. This is a **restricted language profile**, not a normal Node/browser TypeScript runtime.

The compiler parses and type-checks the allowed syntax, rejects unsupported nodes, and lowers the result to a bounded Coenx AST/bytecode. It must never transpile the source and execute the emitted JavaScript.

The first supported constructs should include:

- `const` and bounded `let` declarations with explicit/inferred scalar, vector, entity, and event types;
- pure functions with declared input/output types and bounded call depth;
- `if/else`, `switch` over bounded enum-like values, and comparison/boolean operators;
- bounded `for` loops and safe collection iteration with statically known or runtime-capped iteration counts;
- typed arrays/records with size limits;
- explicit Coenx APIs for scene objects, transforms, animation/timeline, input events, state, physics forces/queries, audio cues, and host messages;
- deterministic math and seeded random APIs.

Disallowed in the first language version: imports, filesystem/network access, `window`/`document`, DOM access, arbitrary promises/async tasks, dynamic evaluation, reflection, unbounded recursion, unbounded loops, native process access, and ambient random/time APIs.

This gives the agent TypeScript-like affordances and autocomplete through an active Coenx language server while keeping execution inspectable, replayable, and bounded. CML remains the declarative scene/asset/style surface; both compile to the same versioned composition model.

## Schema versioning

Version 1 must remain readable. New hierarchy, physics, constraints, custom components, and verification metadata require a versioned schema evolution (likely version 2 or a compatible extension envelope). The migration must include:

- a versioned JSON schema and runtime ABI;
- migration from existing version-1 compositions;
- a compatibility test corpus for old `.coenx4` files;
- clear feature deprecation rules;
- no rewriting old files in place unless the user explicitly requests migration.

## Why not make every project hand-authored JSON

JSON is a useful compiled interchange format, but it is verbose for storyboarding, reuse, and high-level intent. CML and typed builders reduce the amount of brittle low-level data the agent has to invent. Both compile to the same typed graph.

## Acceptance criteria

- Every supported feature has a typed authoring schema and reference example.
- CML and structured composition produce equivalent compiled models for shared features.
- Schema migrations preserve old projects or fail with precise, actionable compatibility errors.
- Untrusted custom modules cannot access ambient system APIs.

## Review required

1. Do you approve keeping CML plus a typed structured composition API as the two authoring surfaces for one model?
2. Do you approve versioned schema evolution instead of replacing version 1 in place?
3. Should arbitrary JavaScript remain permanently disallowed in project data, with sandboxed WASM as the only future custom-code route?

**Review outcome (2026-12-12): APPROVED.** Keep CML plus the typed structured composition model and schema evolution. Add a TypeScript-inspired `.coenx.ts` language profile with declarations, functions, conditions, bounded loops, typed records/arrays, deterministic math/random, and built-in Coenx APIs. The compiler parses and type-checks the restricted grammar, then lowers it into bounded typed Coenx AST/bytecode; it never executes JavaScript or transpiled TypeScript. Add an integrated, versioned Coenx documentation/LSP experience so the agent can discover supported syntax and APIs. Arbitrary JavaScript, ambient system APIs, and custom WASM extensions are not part of the first release.

---

# 12. S10 — Agent authoring workflow: plan first, then build

**Proposed decision:** The agent internally creates and follows a storyboard/project contract before authoring. This should not force ordinary users to review or understand every internal design decision. The initial product workflow is optimized for students, educational explanations, and interactive learning, while the underlying scene/runtime engine remains reusable for other content later.

## Required generation stages

The storyboard is primarily an internal planning artifact. It is not a mandatory approval form for every user. The agent should expose a concise preview only when it materially improves user control or when a decision cannot safely be inferred.

### Stage A: interpret the request

Resolve the output target, intended audience, aspect ratio, duration, required interaction types, custom behavior needs, physics scope, assets, narration, and content sources. Do not invent an asset, factual claim, or required behavior.

### Stage B: create a machine-readable project contract

Create a contract that contains:

- project goal and success criteria;
- storyboard/scene list, duration, and purpose;
- key visual elements and exact text/data;
- object IDs and grouping plan;
- animation and transition requirements;
- interaction graph (triggers, preconditions, actions, expected visible outcomes);
- physics world settings and expected invariants/outcomes;
- asset inventory, provenance, and expected decode types;
- audio/narration timing plan;
- required capabilities/backends;
- expected test cases and resource budgets.

### Stage C: generate the scene graph

The agent generates the typed composition/CML from the approved contract. IDs and references must be stable, all objects must have declared intent, and interactive objects must identify their hit regions and accessible counterparts.

### Stage D: validate and execute

The system compiles the project, runs deterministic static checks, then runs only the relevant simulation and browser tests. The agent receives exact structured diagnostics rather than a generic “failed” string.

### Stage E: revise targeted work

The agent repairs the affected scene/node/action/component instead of rewriting the whole project. The test runner reruns the failed checks and relevant regression tests.

### Stage F: review and publish

The agent reports what was created, what passed, what was repaired, and any remaining limitation. If an issue changes the user's intent, learning objective, answer key, source selection, privacy boundary, or requires a product decision, it asks before proceeding. Otherwise, it completes the workflow without making the user approve every internal scene/node decision.

## Initial product focus

The first user-facing skill/workflow should focus on student-facing educational and explanatory experiences: concept explanations, worked examples, guided interactions, quizzes, visual experiments, and interactive lessons. The engine architecture should remain general, but the initial milestone does not promise a complete motion-graphics studio, arbitrary creative animation suite, or highly technical simulation authoring environment. Those can be later product profiles after the student/education workflow is reliable.

## Why this is recommended

A scene plan becomes a contract between the agent and the engine. It lets the engine check if the project contains all required scenes, actions, and assets, rather than judging an unstructured output after generation. It also makes targeted repair practical because failures can point to a specific property or event.

## Why not rely on “make a good video” in the system prompt

A prompt is not an enforcement mechanism. The agent can misunderstand it, omit features, or generate invalid logic. Tests and runtime validators must be independent of the agent's assertions. The agent can propose tests, but the engine must retain its own checks based on the approved contract and feature definitions.

## Acceptance criteria

- Every output includes the project contract used to produce it.
- Every requested interaction has at least one expected action/result assertion.
- Every required visual element maps to a node or component instance.
- Every required asset has a validated source and resolved file.
- The agent cannot mark its own output verified.

## Review required

1. Do you approve “spec/storyboard first, composition second” as a mandatory generation flow?
2. Should the system generate independent acceptance tests from that contract before implementation begins?
3. Should the agent be allowed to simplify a scene only after it records which requested criterion is no longer satisfied and obtains approval?

**Review outcome (2026-12-11): APPROVED.** Storyboarding is mandatory internally, but routine user approval is not. The first product workflow prioritizes students, educational explanations, and interactive lessons; broader creative/technical authoring remains a later expansion while the engine stays reusable.

---

# 13. S11 — Correctness model and verification gates

**Proposed decision:** Use a fail-closed, multi-stage verification state machine. No single validator, LLM judge, or export process can declare an artifact verified.

## Proposed states

```text
DRAFT
  -> COMPILED
  -> STRUCTURALLY_VALID
  -> CAPABILITY_VALIDATED
  -> SIMULATION_VALIDATED
  -> BROWSER_VALIDATED
  -> VISUAL_AND_AUDIO_REVIEWED
  -> VERIFIED
  -> PUBLISHED
```

A failure at any step moves the artifact to `FAILED` or `NEEDS_REPAIR`. Modifying the source, scene graph, assets, runtime, or component bundle invalidates the previous verification hash and requires affected gates to run again.

## Required gates

### Gate 1: schema and model validation

Check required fields, IDs, references, bounds, finite values, recursion depth, AST limits, timeline validity, duplicate resources, missing targets, and physics references.

### Gate 2: capability validation

Extract every required feature from the composition. Ask the capability planner whether the selected runtime/backend implements it. Reject unknown or partial-required features.

### Gate 3: asset and packaging validation

Resolve all project-relative assets under the allowed project root, decode them with bounded tools, verify MIME/duration/dimensions, embed or package them, and reject missing/unsafe/remote resources unless the project explicitly includes a consented import workflow.

### Gate 4: deterministic logic and physics tests

Run the interaction event sequence from the project contract. Verify state transitions, expected branch reachability, invariants, event order, joint/contact constraints, and replay hashes. Fuzz boundary values for supported features.

### Gate 5: actual browser execution

Open the exact packed `.coenx4` artifact in the supported browser test matrix. Test actual Canvas rendering, clicks, keyboard navigation, hover, drag, text input, selection, timers, scene changes, physics interaction, audio playback, pause/resume/seek, and `destroy()` cleanup. Do not only test an isolated source renderer or a manually recreated HTML page.

### Gate 6: visual verification

Capture defined keyframes and interaction states. Check element presence, clipping, bounds, text overflow, contrast, focus visibility, layout consistency, and screenshot regressions. Automated screenshot diffs need tolerances for platform font/rendering differences. Visual aesthetics still needs a separate reviewer or explicitly labeled heuristic score.

### Gate 7: audio/media verification

Verify stream presence, decoder success, timing, clipping/silence, and synchronization against the authored plan. For video nodes, verify decoding and frame availability.

### Gate 8: app delivery verification

Verify that the artifact is saved in the project/session directory, served by the file API, read by the app viewer, unpacks in-browser, mounts, and emits events to the expected host integration.

## Persistent objective and TODO tree

The verifier must be connected to a real objective/task system, not merely ask the agent to remember a markdown checklist. This system is responsible for keeping the implementation plan and per-project generation work synchronized.

Each task has a stable ID, parent ID, title, rationale, acceptance criteria, dependencies, priority, owner, status, timestamps, evidence links, originating diagnostic IDs, and source/artifact hash where relevant. Tasks may contain child tasks and may be split when implementation reveals necessary work. The system must retain an audit history instead of overwriting why a task changed.

Required behavior:

- The agent creates a task tree from the approved plan and can add nested tasks when new work is discovered.
- A parent cannot be marked complete while required child tasks or acceptance criteria remain open.
- Status changes are recorded at the time they occur, with timestamps and evidence. The agent must update statuses after meaningful tool/build/test milestones, not only at the end of a session.
- A task cannot be marked `DONE` merely because code was written. It needs its required test/build/review evidence.
- When tests discover a new defect, the agent creates a linked task or diagnostic rather than hiding it in free-form notes.
- Scope changes, removed requirements, and blocked tasks are recorded explicitly.

### Task control profiles

1. **Smart/autonomous:** the agent decomposes goals, creates nested tasks, orders dependencies, updates statuses, and proposes or performs allowed changes. Evidence is still required to mark work done.
2. **Semantic planning:** the user describes the goal in natural language; the system interprets the intent, builds the objective/task tree, connects related work, and explains the decomposition. The user does not need to write task syntax manually.
3. **Semi-manual:** the agent manages and updates child tasks, but the user approves milestone completion, scope changes, task deletion, and material reprioritization.
4. **Fully manual:** the user controls task creation, ordering, and status transitions. The agent may suggest changes but cannot apply them without permission.

These are workflow profiles, not four separate data systems. They share one task graph and evidence model. A project may use semantic planning with semi-manual execution, for example.

## Structured diagnostics

Every failure should be machine-readable with fields such as:

- `code`, `severity`, `stage`, `message`;
- `sceneId`, `nodeId`, `componentId`, and `propertyPath`;
- `expected`, `actual`, and relevant numeric tolerance;
- `frame`, `physicsTick`, or `eventId`;
- `evidencePath` (screenshot, replay, log, trace, asset);
- `repairClass` (`safe-auto`, `agent-rewrite`, `human-decision`, `unsupported`);
- `suggestedAction`, `reproSteps`, and `sourceHash`.

## What the engine can and cannot guarantee

It can guarantee that the declared tests passed for the exact content hash, engine build, and runtime matrix recorded in the report. It cannot honestly guarantee that a design is beautiful, that a scientific explanation is correct without trusted sources and domain review, or that every future browser/device behaves identically.

## Why not let an LLM “look at it and decide”

An LLM reviewer can help identify visual problems, but it is not a substitute for a physics assertion, test assertion, browser exception check, media decode test, or content source. The generator and reviewer may share the same blind spots. Independent machine-checkable evidence must decide technical pass/fail.

## Acceptance criteria

- `VERIFIED` is impossible when any required gate has failed, skipped, timed out, or returned an unknown status.
- `VERIFIED` includes a content hash, runtime/engine versions, required capabilities, test results, and proof artifacts.
- A source/asset/runtime change invalidates the matching verification record.
- The `.coenx4` validator's returned `ok` field is checked explicitly; the current false-positive path is covered by a regression test.

## Review required

1. Do you approve the staged fail-closed verification state machine?
2. Should subjective visual quality be a separate review dimension rather than a binary machine claim?
3. Must a required test that times out or cannot run count as a failure, never as a pass?

**Review outcome (2026-12-11): APPROVED WITH TODO-SYSTEM EXPANSION.** Fail-closed verification and structured diagnostics are approved. The agent must maintain a hierarchical, evidence-backed objective/TODO graph with nested tasks, timestamps, dependencies, status history, and smart, semantic, semi-manual, and fully manual operating profiles. LLM review is optional and budgeted; deterministic evidence decides technical pass/fail.

---

# 14. S12 — Automatic repairs versus agent rewrites

**Proposed decision:** The engine may automatically repair only deterministic, unambiguous, semantics-preserving defects. Any change that requires intent or design judgment must be sent back to the agent or user.

## Repair classes

### Class A: safe automatic repair

Examples:

- fill a documented optional field with its documented default;
- normalize a value within an explicitly declared safe range when the schema states the correct normalization rule;
- resolve a unique unambiguous internal reference;
- sort data where the schema explicitly defines order as irrelevant;
- rebuild disposable caches, generated manifests, or derived indexes;
- repackage a valid composition after a packaging-only fault;
- choose a declared font fallback when the project explicitly allows fallback and glyph coverage is verified.

Every automatic repair must produce a diff, a reason code, and a log entry. It must not silently change the author's intended composition.

### Class B: agent rewrite required

Examples:

- a missing scene or incomplete storyboard beat;
- impossible or contradictory interaction logic;
- a broken branch or unreachable required outcome;
- physics that violates the declared behavior or invariant;
- a visual object that is missing, clipped, unreadable, or placed incorrectly;
- invalid use of a custom component;
- an unsupported capability that needs a different implementation.

The engine returns the structured diagnostics and targeted context to the agent. The agent edits only the affected scene/node/action/component and reruns the relevant checks.

### Class C: user/human decision required

Examples:

- removing a requested feature;
- changing the learning objective, scientific statement, answer key, or source;
- replacing a copyrighted/licensed asset or a user-supplied asset with a different one;
- materially changing pacing, duration, style, story, or visual meaning;
- degrading quality to satisfy a resource budget.

The engine must not make those choices autonomously.

### Class D: unsupported or unfixable

If a capability cannot be safely implemented, or the repair budget is exhausted, the artifact remains unverified. The agent must explain the remaining limitation. It cannot create a success label just because the user asked for one.

## Repair loop

1. A deterministic gate returns diagnostics.
2. The failure is classified by repair class.
3. Safe auto-fixes run with a complete diff.
4. Agent-rewrite failures are grouped by root cause and sent to the authoring agent with the smallest relevant scene context.
5. The agent proposes and applies a focused revision.
6. A cheap targeted test runs first; the final pipeline reruns the full affected regression set.
7. The system compares the new source hash, diagnostic fingerprint, and test results.
8. If there is no progress or the same issue recurs, stop and escalate rather than loop forever.

## Proposed budgets

Start with a maximum of five agent rewrite attempts for one root-cause group and twelve total rewrite rounds for a project. Use cheaper checks during the loop and reserve the full browser/visual suite for meaningful checkpoints and final verification. These are provisional values and must be benchmarked.

## Why not repair every issue automatically

A “repair” that guesses intent can make the project less correct while making the validator happy. A validator should not silently delete a broken behavior, shrink a scene until content fits, or change the meaning of a lesson. Safe repairs must be deterministic; meaning-changing repairs belong to the agent/user.

## Why not rewrite the entire project after every failure

Whole-project regeneration discards already-correct work, changes unrelated content, consumes more tokens, and introduces regressions. Node/scene-level diagnostics make local repair more reliable and easier to review.

## Acceptance criteria

- Every repair is classified and logged.
- Auto-repairs produce a reviewable patch/diff.
- Agent rewrites name the exact diagnostics they are fixing.
- A no-progress loop stops and reports the blocker.
- An exhausted repair budget never results in `VERIFIED`.

## Review required

1. Do you approve these repair classes?
2. Do you approve the proposed limits of 5 per root-cause group / 12 total rounds as a starting budget?
3. Should meaning-changing repairs always require your approval?

**Review outcome (2026-12-11): APPROVED.** Keep the repair classes, begin with measured limits of five attempts per root-cause group and twelve total rounds, and always require approval for meaning-changing repairs. The verifier must stop on no progress.

---

# 15. S13 — Canonical agent/server tools and orchestration

**Proposed decision:** Keep one canonical Coenx tool registry and make its schemas enforce the new workflow. Skills and prompts must be generated/reconciled from the same source of truth.

## Proposed tool surface

The exact tool names can be finalized during S13, but responsibilities should be separated:

1. **Capabilities:** return a versioned capability matrix and runtime probes.
2. **Create/inspect project contract:** produce or inspect storyboard, scene graph, requirements, and expected tests.
3. **Compile/validate:** compile CML/structured model and return typed diagnostics.
4. **Preview:** render requested frames/states from a draft using the actual Canvas runtime or the MP4 renderer, depending on target.
5. **Simulate/test:** execute declared interactions/physics replay and report outcomes.
6. **Repair assistance:** return diagnostics and allow safe deterministic repair or request agent rewrite.
7. **Export/pack:** produce MP4 or `.coenx4` with a concrete, typed target/profile/capability contract.
8. **Verify:** execute the required final gates and return a machine-readable verification report.
9. **Inspect/report:** inspect artifact manifest, runtime state, screenshots, physics diagnostics, and verification evidence.
10. **Audio/media operations:** generate/validate audio and resolve/decode local assets through permission-aware paths.

Avoid exposing tools whose descriptions promise parameters or features that their schemas do not accept. Tool registry tests must assert the canonical names, parameters, and output metadata used by the skills.

## Why separate tools by responsibility

A monolithic “generate video” tool obscures which phase failed and makes repair difficult. Separate compile, simulate, preview, package, and verify operations allow the agent to use cheap diagnostics first and only spend on expensive work when a real checkpoint is reached.

## Current integration issues to address

- Fix `.coenx4` verification so returned validation failures cannot be treated as success.
- Wire the renderer planner into the actual export path and make required features hard requirements.
- Reconcile missing/stale preview/reference/inspect claims against the canonical registry.
- Give the lesson tool its actual structured lesson-generation implementation and provenance contract.
- Make tool output paths match the app's file serving/preview contract and never expose `/$bunfs/...` paths to the agent.
- Remove the expensive/brittle offline-baking expectation from the interactive `.coenx4` pack path.
- Make the newly produced interactive artifact open directly in the DiveeOI side tab using the app's own Coenx viewer and runtime.
- Add a typed host-event bridge so only explicitly authored interactions send selected events/payloads to the agent.
- Add agent-facing inspect/debug tools for live scene state, event history, object transforms, physics state, resource metrics, and diagnostic evidence.
- Add server tool integration tests and app delivery E2E tests.
- Keep permissions and output directories confined to the active project/worktree or an explicitly approved external directory.

## Acceptance criteria

- The registry has a machine-checked canonical tool catalogue.
- Every documented tool exists and every registered tool has current documentation.
- Export schemas expose the real supported options and reject unsupported ones.
- A tool cannot publish an artifact that has not passed its required verification gates.

## Review required

1. Do you approve splitting the workflow into contract/compile/preview/simulate/repair/export/verify responsibilities?
2. Should all agent-facing Coenx tools be defined from one canonical schema/registry rather than repeated manually in skills and prompts?
3. Should a generic lesson pack be forbidden from calling itself a validated interactive lesson?

**Review outcome (2026-12-11): APPROVED WITH DELIVERY REQUIREMENTS MOVED INTO S14.** Keep one canonical tool registry, schema-backed tool contracts, and reconciled skills/prompts. The interactive output workflow must produce a directly viewable draft without expensive physics/frame baking; S14 defines the exact package/viewer boundary.

---

# 16. S14 — `.coenx4` runtime, packaging, and application delivery

**Revised proposal:** `.coenx4` is a lightweight renderable project package, not a bundled web application that DiveeOI must open inside an iframe. The DiveeOI app owns the in-app viewer and mounts the shared Coenx runtime directly. A minimal HTML bootstrap is only for standalone playback. The package must not expose private engine implementation details.

## Package contract: renderable source first

The core `.coenx4` payload contains only what is required to reconstruct and render the authored experience:

- the versioned, renderable Coenx composition/scene graph (the canonical runtime input);
- project-local assets needed by that composition: fonts, images, video/audio sources, and licensed asset notices where applicable;
- a minimal public package index sufficient to find the composition and its assets and verify file integrity;
- optional authored source files when explicitly retained for editing/debugging (for example CML and the typed Coenx script source).

The public package index must stay minimal. It may expose the container/schema version, the composition entry name, asset entry names, and integrity hashes needed by the loader. It must **not** expose internal architecture, renderer-selection logic, backend capability tables, physics library/build fingerprints, WASM internals, hardware/device fingerprints, environment paths, internal tool names, agent prompts, private verification traces, or server-side implementation metadata. Secrets, access tokens, private answer keys, and internal filesystem paths are never package content.

The full verification report, test traces, environment/build details, and private implementation metadata remain in the DiveeOI project/session verification store, associated with the artifact hash. They are not embedded in the public `.coenx4` package. A public integrity hash is not a substitute for a private verification record.

## Standalone versus DiveeOI app playback

There are two hosts for the same renderable composition:

1. **DiveeOI app viewer (primary product path):** the side tab reads the `.coenx4` composition and assets through the app's file/session API, then mounts the Coenx runtime already bundled with the app. It paints the scene into the app viewer's Canvas and wires input, state, events, agent communication, and debugging through the app host adapter. It does not open or depend on `player.html`, a nested browser page, or a second independently bundled runtime.
2. **Standalone playback (optional delivery path):** when standalone export is requested, produce a minimal HTML bootstrap shell that loads the same runtime contract and the same renderable composition. Its only responsibility is to mount and run the Coenx player. It is not a second authoring environment and does not contain custom application UI.

The two hosts must use the same versioned composition semantics, renderer, interaction engine, and physics adapter. Host-specific integrations (agent bridge, progress persistence, session controls) are provided by the app host; standalone playback does not invent those services.

## Fast interactive packaging: no physics bake or video render

Creating an interactive `.coenx4` must be cheap. Its normal generation path performs only:

1. parse/compile the authoring files into the renderable Coenx scene representation;
2. run bounded structural and capability checks;
3. resolve and bundle/normalize required local assets;
4. write the package atomically;
5. return its app-visible path and open the side tab.

It must **not** render every frame, encode an MP4, pre-bake interactive physics, precompute every possible interaction branch, or compile every shader as part of normal package creation. Interactive physics runs live at playback time through the selected WASM/runtime adapter. WebGL2 shaders compile lazily when that renderer is selected and the relevant feature is first used; shader/program caches are bounded. If WebGL2 fails or takes too long to initialize, the app opens using Canvas2D and preserves scene state.

Physics baking is an MP4/export operation or an explicit optional cache operation, never a requirement for `.coenx4` interactivity. MP4 export remains a separate deterministic frame-rendering job with an explicit agent-defined input track.

## Direct side-tab viewing and verification lifecycle

A successfully written package should be directly viewable in the DiveeOI side tab without requiring a second compile/export round. The app may mount a structurally valid draft immediately while deeper independent checks continue. Its state must be visibly and machine-readably `DRAFT` or `VERIFYING` until all required verification gates pass. Immediate preview does not mean false publication: only a passing artifact hash may become `VERIFIED`/`PUBLISHED`.

The side tab must expose play, pause, restart, and appropriate scene controls. It must mount the same Canvas runtime used by standalone playback. Resource initialization should be lazy: decode visible assets first, initialize physics only for scenes that need it, create GPU resources only for the selected backend, and dispose them when the tab closes.

## Explicit agent event bridge

The app host owns communication between the viewer and the agent. The runtime must not forward every pointer move or every click to the model. Instead:

- A composition may explicitly declare an action such as `notifyAgent`/`requestAgentAction` with a typed event name and schema-validated payload.
- Only that declared action crosses the host boundary. Ordinary input and animation events remain inside the runtime.
- The app validates the event name, payload size, allowed fields, frequency, and session permissions before forwarding it to the agent.
- Payloads should describe the meaningful result (for example, `door-unlocked`, `puzzle-step-complete`, or a selected answer ID), not a raw continuous stream of coordinates unless the project explicitly needs it.
- Sensitive grading data and answer keys remain server-authoritative; a learner-visible project cannot reveal secret answer data to the client.
- Agent inspection is on-demand or explicitly event-triggered. The agent can request a scene snapshot/state summary, active scene/node IDs, selected object properties, interaction/event history, physics body state, and relevant debug evidence.
- The debugger uses the same event stream and snapshots so the agent can reconstruct what happened without continuously receiving screenshots or burning model tokens.

## BunFS and output-path contract

The agent must never receive a `/$bunfs/...` pseudo-path as an artifact path or be told to repair a BunFS problem. The server must resolve output through the active workspace/session artifact abstraction, not assume that `process.cwd()` or a module path inside a compiled Bun binary is a writable project directory.

Required behavior:

- Use the canonical workspace/session file service to identify the project artifact destination.
- If a real workspace path exists, stage the file inside the permitted root and atomically rename it into `renders/` or the approved artifact directory.
- If the packaged server has no normal OS path, use a supported session artifact writer/storage adapter; do not fall back to a global hidden home directory or a virtual BunFS path.
- Return only the stable session-relative path/file ID understood by the app file API.
- Preserve permission checks for external directories and overwrite behavior.
- Test source Bun and the compiled server binary through the actual side-tab file endpoint.
- If no authorized storage route exists, fail with a structured actionable storage diagnostic, not an internal BunFS stack trace.

## Cleanup and lifecycle

The app viewer owns its runtime handle and destroys all listeners, observers, workers, textures, media elements, audio nodes, physics worlds, and caches when the tab closes or the source artifact changes. Event forwarding is session-scoped and is disabled when the viewer is disposed.

## Acceptance criteria

- The app viewer mounts the renderable Coenx composition directly in its own Canvas; it does not use the standalone HTML shell.
- Standalone HTML is generated only for standalone playback and only bootstraps the same runtime contract.
- `.coenx4` package creation does not require MP4 rendering, per-frame rendering, or physics baking.
- Interactive physics runs live; optional precomputation is never a package prerequisite.
- Shader compilation is lazy and bounded; WebGL2 failure falls back to Canvas2D without losing authoritative state.
- The side tab can open a newly produced structurally valid draft immediately and clearly distinguishes `VERIFYING` from `VERIFIED`.
- Only explicitly declared, schema-validated, rate-limited interaction events are forwarded to the agent.
- The agent can inspect relevant scene/debug state on demand without continuous token-heavy telemetry.
- The public package index contains no private implementation or machine/environment details.
- No agent-facing tool result exposes `/$bunfs` paths. Source and compiled-server flows both write/read the artifact through the session API.
- Existing version-1 `.coenx4` files retain a tested compatibility path; unsupported legacy features are explicit, not silently changed.

## Review required

1. Do you approve the split between the renderable `.coenx4` composition/assets and the optional standalone HTML bootstrap, with the DiveeOI app viewer mounting the same runtime directly?
2. Do you approve the minimal public package index and keeping engine/backend/physics fingerprints, device details, private verification traces, and internal metadata out of the package?
3. Do you approve fast interactive packaging with no physics/frame baking, lazy shader setup, and immediate side-tab draft preview while deeper verification continues?
4. Do you approve the explicit event bridge: only composition-declared meaningful events are sent to the agent, while the agent may request scene/debug inspection on demand?
5. Do you approve the BunFS fix as an output-storage architecture requirement: use workspace/session storage abstraction and never expose virtual BunFS paths to the agent?

**Recommended answers:** yes / yes / yes / yes / yes.

**Review outcome (2026-12-11): APPROVED WITH EXPLICIT PACKAGE-BOUNDARY CLARIFICATION.** The user approved all five delivery requirements. `.coenx4` contains the renderable composition/source and assets plus only a minimal loader index; it must not expose private implementation details. The DiveeOI app reads the renderable source and mounts its own bundled Coenx runtime directly in its side-tab viewer. A minimal `player.html` bootstrap is generated only for standalone playback. The viewer communicates only explicitly authored, meaningful events to the agent and supports on-demand inspection/debug state. Interactive packing stays lightweight and does not bake physics or encode frames. BunFS paths are never exposed; output uses the workspace/session artifact abstraction.

---

# 17. S15 — Assets, video, audio, narration, and educational provenance

**Proposed decision:** Keep media assets local/embedded in the package and give every media source a typed, inspectable contract. Keep factual and educational provenance attached to the scene/content that uses it.

## Asset contract

Each asset should declare a stable key, media type, source path or embedded data reference, dimensions/duration where relevant, byte budget, decoder requirements, license/provenance, and fallback policy. Assets should be resolved within the project root unless a separate user-approved import operation explicitly brings them into the project.

Video nodes should declare seek offset, playback rate, fit behavior, decode/loop behavior, and fallback frame. Audio clips should declare kind, source, start/duration, trims, volume, loop, and fades. Narration timing should have a relation to scene/word or segment timing where available.

## Canvas integration

- Video frames are decoded using browser media APIs and drawn into Canvas.
- Audio playback remains an audio runtime synchronized to simulation/timeline time.
- Fonts are loaded before the first verified frame; unknown/missing glyphs become explicit diagnostics.
- Media decode failures become runtime failures if the asset is required.
- A static fallback frame is only accepted if the contract says it is an acceptable fallback.

## Educational provenance

For educational projects, claims, data, explanations, and answer keys must be tied to source passages/IDs and the learning objective. The interactive lesson tool must create actual lesson structure and citations instead of merely packing generic CML after a source check. Learner-visible content should show citations where appropriate; internal metadata alone is not enough for a user-facing educational claim.

## Why this matters

A project can be technically valid but still be factually or educationally wrong. Separating provenance from rendering lets the engine test that a claim has a source and lets a reviewer inspect whether the scene faithfully explains it. It does not claim that source presence alone proves semantic truth.

## Acceptance criteria

- No required asset can silently be missing or remotely fetched without authorization.
- Audio/video decode is tested in the real player.
- Required narration and media timing have test assertions.
- Asset licenses/provenance are retained in the package.
- Educational claims and answer keys preserve exact source/provenance references.

## Review required

1. Do you approve local/embedded assets as the default, with explicit user-authorized imports for external media?
2. Should every required audio/video asset be decoded in the actual browser verification run?
3. Should Targeted Learning require source-grounded content and a separate correctness review before publishing?

**Review outcome (2026-12-11): APPROVED.** Use the existing authenticated DiveeOI Voice bridge for narration/TTS and Targeted Learning retrieval/source verification for educational claims. Lessons must be structured and source-grounded; a generic CML pack cannot claim to be a validated lesson.

---

# 18. S16 — Performance, memory, and low-powered devices

**Proposed decision:** Define measurable device tiers and resource budgets before adding expensive effects or a GPU renderer. Keep the runtime responsive under load and make overload visible.

## Performance targets to measure

Create benchmark fixtures with 10, 50, 100, 250, and 500 physics bodies, and compositions containing increasing counts of vector nodes, text nodes, effects, images, video textures, custom components, and interactions.

Measure:

- Canvas frame time p50/p95/p99;
- physics tick time p50/p95/p99;
- input-to-visible-feedback latency;
- interaction dispatch cost;
- asset/font/video decode time;
- startup time and WASM initialization time;
- peak resident memory and browser heap growth;
- cache sizes and eviction behavior;
- battery/power-sensitive CPU load where practical;
- MP4 total render throughput and encode speed;
- background-tab pause/resume behavior.

## Proposed device support tiers

These are **initial engineering targets**, not promises until measured on actual representative devices. They answer the requested minimum-machine question and give the resource governor concrete profiles to test.

| Tier | Reference device | Renderer policy | Initial target workload |
|---|---|---|---|
| Minimum/low-end | 2 logical CPU cores, 4 GB system RAM, integrated GPU or software rendering, modern browser with Canvas2D | Canvas2D fallback; WebGL2 used only if probe and benchmark pass | 1280×720 at 30 render FPS, 60 Hz physics, about 25–50 simple dynamic bodies, conservative texture/effect budgets |
| Recommended | 4 logical CPU cores, 8 GB system RAM, integrated/discrete GPU with stable WebGL2 | WebGL2 default; Canvas2D recovery path | 1920×1080 at 30–60 render FPS, 60 Hz physics, about 100–250 simple dynamic bodies |
| High-performance | 8 logical CPU cores, 16 GB system RAM, capable GPU with stable WebGL2 | WebGL2; evaluate WebGPU later | 1440p/4K and heavier particle/texture scenes, up to 500 simple bodies only where measured |

The body counts refer to simple rigid-body scenes, not arbitrary meshes, complex collision shapes, 4K textures, or hundreds of simultaneous video decoders. Scene complexity is multidimensional and must be budgeted by physics bodies, collider complexity, draw calls, pixels, texture bytes, decoded media, effects, and script work.

A device below the minimum tier should still open a project where possible, but Coenx may reduce render resolution/frame rate, disable optional effects, or reject a scene whose declared mandatory workload exceeds device capability. It must not silently change simulation semantics.

## Proposed budgets to establish

The first implementation should establish separate budgets for:

- maintain 30 FPS for the defined baseline interactive scene on the low-end tier;
- avoid unbounded allocations and unbounded caches;
- target input feedback within 100 ms at p95 for ordinary interactions;
- pause or reduce background work when the viewer is hidden;
- use one active export by default and bounded thread counts;
- expose a quality/resource profile that tells the agent which effects and body counts fit the target device.

These are proposed product targets, not claims that the current system already achieves them.

## Why not set arbitrary high numbers now

A target such as “1000 bodies at 60 FPS on every laptop” has no engineering meaning without a scene definition, body complexity, render load, and hardware target. A benchmark suite gives us a defensible budget. The current 500-body limit is a validator ceiling, not proof that 500 bodies render smoothly.

## Worker architecture

OffscreenCanvas and Worker rendering should be evaluated after profiling. Worker rendering can reduce main-thread pressure, but adds message/ownership complexity, and text input/accessibility still belong on the main thread. The architecture should support a worker implementation without requiring it for baseline correctness.

The resource governor must detect device capability and runtime pressure without running expensive benchmark loops on every open. Capability probes are cached per runtime/device session, while actual pressure is observed from frame-time, memory/cache counters, and worker backlog. The app must be usable on the minimum tier without a GPU worker.

## Acceptance criteria

- Benchmarks report p50/p95/p99 and peak memory for repeatable fixtures.
- Runtime budgets are enforced by capabilities and validation.
- A project that exceeds its budget is degraded only through an explicitly approved quality policy, or rejected.
- No silent physics-step dropping or asset eviction of required content.

## Review required

1. Do you approve performance targets being established from measured device tiers rather than guessed maximums?
2. Is 30 FPS on the defined low-end baseline the minimum interactive target, with 60 FPS where hardware permits?
3. Should exceeding a hard budget fail verification instead of silently lowering quality?

**Review outcome (2026-12-11): APPROVED.** Performance and low-resource operation are first-class constraints. Initial minimum target: 2 CPU cores / 4 GB RAM / Canvas2D-capable modern browser at 720p30 with 60 Hz physics and 25–50 simple bodies; recommended: 4 cores / 8 GB / stable WebGL2 at 1080p30–60 with 100–250 simple bodies. These are provisional benchmark targets, not unmeasured guarantees.

---

# 19. S17 — Security and failure containment

**Proposed decision:** Treat every agent-authored composition, asset path, archive entry, extension module, and verification input as untrusted until it passes validation.

## Required controls

- No arbitrary JavaScript execution in project data.
- Strict ZIP/container entry validation, path traversal rejection, size/count limits, CRC/integrity verification, and bounded decompression.
- Project-root path confinement for assets and QA input paths; symlink escapes must be rejected.
- Permission checks for external directories and writes.
- WASM custom modules, if approved, receive only explicitly granted host imports and bounded fuel/memory/time.
- No ambient network, filesystem, shell, or process access from project code.
- Timeouts and output-size limits for FFmpeg/FFprobe and any external tool.
- Cancellation and cleanup for physics, renderer, decoder, Worker, and audio tasks.
- A broken plugin or custom component cannot crash or freeze the host app indefinitely.
- The verification tool validates what it actually receives and fails closed if a checker crashes, times out, or returns malformed data.

## Why this is essential

An interactive video package is executable behavior. Even when the scene language is declarative, media decoders, archives, custom modules, and tool paths cross trust boundaries. A “video file” label does not make a web runtime safe by magic.

## Acceptance criteria

- Malicious/oversized archive and path fixtures fail safely.
- Custom modules run with no ambient capabilities.
- QA tools reject out-of-worktree paths unless permission has been granted.
- Every subprocess has a timeout, cancellation path, and bounded output.
- A checker crash is a failed verification result, never success.

## Review required

1. Do you approve fail-closed handling for untrusted packages and custom modules?
2. Should custom modules have no network/filesystem access by default, with explicit capabilities only?
3. Should the server reject QA/export paths outside the active worktree unless permission is explicitly granted?

**Review outcome (2026-12-11): APPROVED.** Security boundaries, permission checks, restricted authoring execution, bounded resources, and fail-closed behavior are required.

---

# 20. S18 — Test strategy and independent evidence

**Proposed decision:** Test the exact runtime artifact and behavior at several layers. Unit tests are necessary but not sufficient.

## Test layers

### Layer 1: schema/compiler tests

CML grammar, version migration, IDs/references, custom component schemas, invalid ASTs, security limits, asset manifests, capability planning, and serialization round trips.

### Layer 2: physics unit/property tests

Test force integration, impulses, friction, restitution, angular response, collision begin/end, sensors, joints, constraints, sleep/wake, CCD, query results, snapshot/restore, and deterministic event ordering. Use invariant-based and randomized property tests within defined tolerances. Use golden replay fixtures for cases where exact deterministic output is required.

### Layer 3: interaction/state-machine tests

Test every trigger/action/condition combination, branch reachability, state restoration, event ordering, input phases, keyboard and pointer parity, scene navigation, timer behavior, and cancellation.

### Layer 4: renderer correctness tests

Render canonical scenes through Canvas2D and optional GPU backends. Compare key pixels/screenshots within tolerances; detect clipping, missing nodes, overflow, blank frames, and unsupported features. Run fixtures with Arabic/RTL text, fonts, masks, gradients, effects, video textures, and mixed media.

### Layer 5: packed-container browser E2E

Pack a `.coenx4`, open the actual package through its normal bootstrap path in the browser, and perform real click/hover/drag/keyboard/text/physics actions. Verify pixels, state, events, scene changes, audio, replay, and cleanup. Test supported Chromium, Firefox, and WebKit configurations.

### Layer 6: app/server integration

Run the registered tool through the canonical server registry, write to the real project directory, read it through the SDK/file endpoint, open the session viewer, and verify event delivery/persistence. Run both Bun development and compiled server paths where applicable.

### Layer 7: agent-level generation/repair evaluation

Keep a fixed benchmark corpus of user requests that include simple animation, dense motion graphics, button interaction, physics, custom components, multilingual text, narration, media, and intentionally broken compositions. Measure:

- first-pass compile rate;
- first-pass browser pass rate;
- final verified rate after repair;
- repair rounds and no-progress rate;
- regressions introduced by repair;
- unsupported-feature accuracy;
- resource budget failures;
- visual review scores and reviewer disagreement.

The agent must also have an active Coenx language server/LSP during authoring. It should provide type diagnostics, schema completion, symbol navigation, references, and safe rename for the CML/TypeScript-like Coenx language. LSP is a development/authoring service, not a requirement for playback. It must be started on demand, reused, and resource-bounded rather than spawning a new language server per edit.

### Layer 8: release smoke and regression

Open a representative set of existing `.coenx4` files and MP4 exports, test schema migration, compare manifests, and run app packaging/build smoke tests.

## Visual tests for Canvas

Because a Canvas scene is not represented as individual DOM nodes in the accessibility tree, browser automation must use both semantic mappings and visual coordinate/screenshot interactions. Tests should take a screenshot, derive or query a known hit region, perform the click/drag, and compare the resulting Canvas state. Playwright's documented Canvas-app workflow uses screenshots and coordinate-based pointer actions for controls not present in the accessibility tree.

## Why not rely only on screenshots

A screenshot cannot prove that the physics world has correct state, that a hidden branch is reachable, or that an audio stream plays. Conversely, state assertions cannot prove the scene is actually visible or that a Canvas draw path works. Both are needed.

## Acceptance criteria

- Each feature has unit tests and at least one representative browser integration test.
- Every reported release bug adds a regression test.
- Agent evaluation uses stable requests and expected outcomes rather than subjective “looks okay.”
- Full suite, browser suite, and performance suite have separate named results.
- Failed/skipped test counts and environment versions are stored with the artifact verification record.

## Review required

1. Do you approve the layered test strategy including agent-level benchmark requests?
2. Should the actual packed `.coenx4` be the browser E2E subject, not only an unpacked composition mounted directly?
3. Should Firefox/WebKit be part of the initial release matrix, or staged after Chromium is stable?

**Review outcome (2026-12-11): APPROVED WITH TESTING REQUIREMENTS.** Build the full layered test system, including a mandatory real packed `.coenx4` Chromium E2E, cross-browser compatibility tests from the beginning, and an active resource-bounded LSP for the authoring agent. Before asking for user acceptance, the engineering agent must run the first scripted tests and perform manual exploratory testing itself, record the findings, repair regressions, and then provide the verified build/artifact for your independent manual testing.

---

# 21. S19 — Implementation phases and dependency order

**Proposed decision:** Execute in dependency order. Do not begin with new visual effects or GPU work before the simulation, contracts, and verification loop are reliable.

## Phase 0 — Baseline freeze and reconciliation

- Preserve the current worktree and record existing diffs.
- Re-run package/native tests and typecheck as implementation baseline, subject to the repo's resource-aware build policy.
- Reconcile old roadmap, docs, TODO, registered tools, and project skills.
- Fix the `.coenx4` verifier false-positive bug and add a regression test.
- Establish one authoritative current capability/tool registry snapshot.
- Define a session-scoped workspace/artifact storage service and a real filesystem sandbox boundary; source and packaged server builds must never expose BunFS paths.
- Make agent-visible virtual paths map to a confined workspace containing user attachments, generated source, screenshots, videos, render outputs, logs, and tool-produced artifacts.
- Prove standard filesystem commands run inside the sandbox while path traversal, symlink escapes, host filesystem access, network access, and resource exhaustion are blocked.
- Define fast `.coenx4` packaging and the app-side direct Canvas viewer mount contract; prove a packed draft opens without offline frame/physics baking.

**Exit gate:** baseline recorded, no unrelated diffs overwritten, critical false-success bug fixed, current tool/doc truth reconciled, and the exact packed artifact is visible in the app side tab without BunFS/path errors.

## Phase 1 — Product contract decisions

- Complete review of S01–S20 and authorize implementation separately.
- Specify WebGL2-default/Canvas2D-fallback visible Canvas contract and semantic input bridge.
- Define 2D-first/3D-later physics scope and unit conventions.
- Approve the TypeScript-inspired restricted Coenx scripting surface.
- Define educational MVP profile, hidden-by-default storyboard review, and the objective/TODO control modes.
- Define extension/security envelope, public package metadata boundary, and schema migration policy.

**Exit gate:** approved architecture decisions and versioned design spec.

## Phase 2 — Physics selection spike

- Implement repeatable benchmark fixtures.
- Compare Rapier deterministic WASM, Box2D 3.1 WASM, and current custom solver.
- Prove browser/Bun/package initialization and snapshot/replay.
- Choose one canonical physics adapter or record why alternatives fail.

**Exit gate:** engine selection memo, benchmarks, parity fixtures, dependency/license review.

## Phase 3 — Core schema and scene graph v2

- Define migration from composition v1.
- Add groups, prefabs, constraints, physics collider/joint definitions, component schema, and verification metadata.
- Add CML authoring support and typed builder parity.
- Keep the old format readable.

**Exit gate:** schema and migration tests pass; legacy fixtures load.

## Phase 4 — Canvas-first runtime

- Paint all visual nodes and control appearances into one Canvas.
- Make WebGL2 the preferred backend on capable devices and Canvas2D the complete fallback.
- Replace visible DOM overlays with Canvas draw/hit-test logic.
- Add the event-driven input router, semantic focus map, and on-demand native text bridge.
- Make pointer, touch, stylus, keyboard, accessibility, and interaction dispatch operate against one scene graph.
- Add renderer resource governor, shader cache, context-loss recovery, and measurable frame/input latency budgets.

**Exit gate:** the same test compositions work without visible DOM scene controls; keyboard/accessibility tests pass; WebGL2 and Canvas2D pass the same visual/interaction fixtures.

## Phase 5 — Physics integration and replay

- Replace three separate physics implementations with one canonical adapter.
- Implement fixed accumulator, deterministic tick ordering, input log, snapshots, rewind, and overload policy.
- Map physics bodies/constraints to scene graph transforms.
- Add 2D full rigid-body contract; start the 3D phase after 2D gates.

**Exit gate:** physics unit/property tests, replay hashes, browser/MP4 parity fixtures pass.

## Phase 6 — Agent specification and repair workflow

- Build internal project contract/storyboard/test-intent stage optimized for educational/explainer requests.
- Implement the restricted TypeScript-like Coenx language and active LSP.
- Implement the internal, versioned documentation system and agent development bundle (docs collections, skill packs, plugins/tool contracts, commands, hooks, and bootstrap guidance).
- Implement structured diagnostics and repair classification.
- Add safe deterministic auto-repairs.
- Integrate targeted agent rewrite and bounded loop.
- Add the persistent hierarchical objective/TODO graph with smart, semantic, semi-manual, and fully manual profiles.

**Exit gate:** intentionally broken projects are repaired or rejected correctly; no false success; repair log and task/evidence history are inspectable.

## Phase 7 — Final verification and artifact publication

- Add full `.coenx4` browser E2E against the exact package.
- Add app/server file delivery and explicit agent-event bridge E2E.
- Add screenshot/audio/media checks and cross-browser smoke.
- Store private verification evidence against the package/source hash; keep private engine details out of the public package index.
- Make newly packed drafts immediately viewable as `DRAFT`/`VERIFYING`, then transition to `VERIFIED` only after all required gates pass.
- Publish atomically only after all required gates pass.

**Exit gate:** an artifact cannot be published as `VERIFIED` unless the required gates pass for the exact hash; preview does not imply verification.

## Phase 8 — Custom component extensions and advanced 3D

- Stabilize reusable prefabs and declarative custom behavior.
- Add sandboxed WASM custom component support if approved.
- Integrate advanced 3D rigid-body physics and accelerated rendering.
- Evaluate soft-body/cloth/particles only as separate feature contracts.

**Exit gate:** component isolation and capability tests, 3D feature parity, performance budgets.

## Phase 9 — performance, documentation, rollout

- Profile CPU/GPU/memory on the defined 2-core/4 GB minimum, 4-core/8 GB recommended, and high-performance reference tiers.
- Optimize hot paths based on measurement.
- Ship the in-app internal docs experience for Coenx Video, Motion, and DiveeOI; generate/reconcile language/API references, skills, agent setup, plugin/tool definitions, commands, and hooks from canonical schemas. Keep this system private and out of public `.coenx4` metadata/manifests.
- Stage rollout with feature flags and rollback path.
- Run scripted tests and engineering-owned manual exploratory testing before handing the build to the user for independent acceptance testing.

**Exit gate:** release checklist complete, user-approved product contract, no known critical false-success defects.

## Why this order

Physics engine choice affects model and runtime; schema affects authoring; Canvas rendering affects controls and input; verification depends on all of those contracts. Building features in the opposite order creates throwaway work. GPU rendering and custom WASM extensions are deliberately later because they increase the amount of runtime behavior that must be validated.

## Review required

1. Do you approve this dependency order?
2. Should the verifier false-positive and canonical tool/doc reconciliation be treated as Phase 0 blockers?
3. Should full custom WASM and 3D physics be delayed until Canvas 2D, 2D physics, and repair gates are stable?

**Default:** yes / yes / yes.

**Review outcome (2026-12-12): APPROVED.** Execute the phases in the stated dependency order; Phase 0 blockers include preservation of existing work, baseline evidence, verifier false-positive repair, canonical tool/doc reconciliation, the session workspace/artifact boundary, and direct app preview without BunFS leakage. Keep custom WASM and advanced 3D late, after the bounded AST, 2D physics, Canvas, and verification gates are stable.

---

# 22. S20 — Release definition and final acceptance checklist

**Proposed decision:** Coenx is not considered to have reached the new standard until the following conditions are demonstrated in a release candidate.

## Interactive Canvas experience

- [ ] `.coenx4` opens the real Coenx runtime.
- [ ] One visible Canvas is the only visual scene surface.
- [ ] All visual nodes and control appearances are drawn into Canvas.
- [ ] Semantic focus/keyboard/text input remains functional.
- [ ] Pointer, touch, stylus, and keyboard interactions map to stable scene objects.
- [ ] Objects can be moved, transformed, animated, grouped, and reused.
- [ ] Custom components are versioned and capability-checked.

## Physics and determinism

- [ ] Declared 2D rigid-body features pass their tests.
- [ ] 3D physics scope is clearly labeled and tested before being advertised.
- [ ] Fixed-step simulation does not silently lose time.
- [ ] Physics event ordering and replay are deterministic under the supported contract.
- [ ] Snapshots, seek, pause/resume, and recorded MP4 playback are tested.
- [ ] Resource overload is observable and cannot produce a false verified result.

## Agent authoring and repair

- [ ] Agent produces a project contract before authoring.
- [ ] Every required scene/interaction/asset maps to an assertion.
- [ ] Safe auto-repairs are deterministic and logged.
- [ ] Semantic/behavioral defects are sent back to the agent for targeted rewrite.
- [ ] Repair loops are bounded and stop on no progress.
- [ ] Agent cannot declare its own work verified.

## Quality verification

- [ ] Static validation, capability checks, physics/logic simulations, actual browser execution, Canvas screenshots, and media checks all pass.
- [ ] The exact packed artifact is tested, not only an in-memory source object.
- [ ] App/server delivery and event integration pass.
- [ ] Verification includes source hash, engine versions, capabilities, and test evidence.
- [ ] The known `.coenx4` verifier false-positive bug is covered by a regression test.

## Compatibility and release

- [ ] Existing version-1 `.coenx4` artifacts have a tested migration/compatibility path.
- [ ] MP4 remains a conventional passive video.
- [ ] Tool definitions, skills, docs, and capability matrix are consistent.
- [ ] Release builds include the dependencies they require.
- [ ] Rollback/feature-flag procedure exists.
- [ ] No unrelated user changes were overwritten.

## Final review required

1. Do these release gates represent the standard Coenx must meet?
2. Is `VERIFIED` the only success label that should be used for completed interactive projects?
3. Should projects that pass technical checks but lack human visual/content approval be labeled `TECHNICALLY_VERIFIED` rather than fully `VERIFIED`?

**Default:** yes / yes / yes. I recommend separate technical and editorial status because aesthetic quality and factual correctness have parts that cannot be proven by the renderer alone.

**Review outcome (2026-12-12): APPROVED.** The release checklist is accepted. Keep `VERIFIED` reserved for all required technical and editorial gates; use `TECHNICALLY_VERIFIED` when machine-verifiable gates pass but human visual/content approval is still outstanding.

---

# 23. Review ledger

**Last reviewed:** 2026-12-12  
**Current next section:** Phase 0 — preserve baseline, reconcile verifier/tool/docs, and define the session workspace boundary  
**Implementation authorization:** GRANTED BY USER  
**Implementation status:** ACTIVE — Phase 0  

| Section | Topic | Status | Decision / notes |
|---|---|---|---|
| S01 | Output contract and scope | APPROVED | `.coenx4` is interactive; MP4 is passive; no third output contract. MP4 physics requires a deterministic input track or explicit acknowledgement of omitted interaction. |
| S02 | Canvas-only visual stage | APPROVED | One visible Canvas. WebGL2 preferred/default on capable devices; Canvas2D guaranteed fallback; WebGPU optional second priority. |
| S03 | Controls, accessibility, and text input | APPROVED | Canvas paints visible controls. Central event-driven input routing; semantic/focus bridges only as needed; native text bridge activated for editing. Reject inaccessible required controls. |
| S04 | Scene graph and custom components | APPROVED WITH CLARIFICATION | Hierarchical groups/prefabs are first-class. Safe typed AST is normal logic. No custom WASM in first release. WASM is a possible future sandbox; Rust sidecar is trusted native engine infrastructure, not a sandbox for arbitrary generated code. |
| S05 | Physics scope | APPROVED | Complete bounded 2D rigid body first; design 3D now and implement later; soft bodies/cloth/fluids out of current scope. |
| S06 | Physics engine evaluation | APPROVED WITH ENGINEERING CHOICE | Rapier first candidate; same WASM build shared between browser and MP4 if measured feasible; Box2D 3.1 required only as temporary benchmark comparator, not a second production backend. |
| S07 | Fixed timestep and determinism | APPROVED | 60 Hz initial tick; preserve simulation ticks; render may reduce/slow independently; verified MP4 uses an agent-defined deterministic input stack. Live user recording requires explicit mode. |
| S08 | Rendering architecture | APPROVED WITH PRIORITY CHANGE | WebGL2 default where capable; Canvas2D fallback; WebGPU second priority; strong optimization/resource governance required from the beginning. |
| S09 | Authoring and extension compatibility | APPROVED | CML + typed structured model + versioned schema; restricted TypeScript-inspired `.coenx.ts` compiled to bounded typed AST/bytecode; no JavaScript execution or custom WASM in v1; built-in docs and active LSP are required. |
| S10 | Agent planning workflow | APPROVED | Agent must storyboard internally. Ordinary users are not forced to approve every internal scene. Initial user-facing focus: students, education, explanations, and interactive learning. |
| S11 | Correctness and verification gates | APPROVED WITH TODO EXPANSION | Fail-closed independent verification. Persistent hierarchical objective/TODO graph; nested tasks, timestamps, evidence, dependencies, smart/semantic/semi-manual/manual profiles. |
| S12 | Auto-repair versus agent rewrite | APPROVED | Repair classes accepted; starting budgets 5 per root-cause group / 12 total rounds subject to measurement; meaning-changing fixes require approval. |
| S13 | Canonical tools and orchestration | APPROVED WITH DELIVERY REQUIREMENTS | One canonical schema/registry and truthful skills. Direct app preview, agent event bridge, debugging/inspection, and BunFS avoidance are requirements in S14. |
| S14 | `.coenx4` runtime and app delivery | APPROVED WITH PACKAGE-BOUNDARY CLARIFICATION | Renderable composition + assets are the package core; minimal public package index; standalone HTML only for standalone; app mounts its bundled shared runtime directly; fast pack/no physics bake; explicit agent events and on-demand debug inspection; workspace/session storage with no BunFS paths. |
| S15 | Assets, audio, and provenance | APPROVED | Reuse DiveeOI Voice bridge for narration and Targeted Learning for factual/source grounding; real structured lesson generation required. |
| S16 | Performance and resource budgets | APPROVED WITH PROVISIONAL DEVICE TIERS | Minimum target 2 cores/4 GB/720p30/60 Hz/25–50 simple bodies on Canvas2D; recommended 4 cores/8 GB/WebGL2/1080p30–60/100–250 simple bodies. Benchmarks determine actual release claims. |
| S17 | Security and failure containment | APPROVED | Restricted code, capability boundaries, permission-safe assets/storage, bounded resource use, fail-closed verification. |
| S18 | Test strategy and independent evidence | APPROVED WITH ADDED REQUIREMENTS | Real packed artifact E2E, Chromium required, cross-browser tests from beginning, active resource-bounded LSP for agent, engineering manual testing before user acceptance testing. |
| S19 | Implementation phases | APPROVED | Approved dependency order; Phase 0 baseline, verifier, registry/docs reconciliation, session workspace/artifact boundary, direct app preview, and BunFS-safe delivery are blockers. |
| S20 | Release acceptance | APPROVED | Approved release checklist; separate TECHNICALLY_VERIFIED from fully VERIFIED when editorial/content approval remains. |

## Review closure and implementation authorization

- [x] Copy the maintained plan into `docs/plans/` without overwriting the existing renderer roadmap. SHA-256 verified against the downloaded source.
- [x] Record all S01–S20 approvals on 2026-12-12.
- [x] Approve the restricted TypeScript-inspired `.coenx.ts` language and built-in documentation/LSP requirement.
- [x] Approve the implementation phase order and release acceptance gates.
- [x] Grant consolidated implementation authorization.
- [x] Add the session-scoped virtual filesystem sandbox and integrated internal documentation/agent-development system to the approved architecture.

## Global implementation authorization

**Implementation authorization: GRANTED.** Execute Phase 0 first. This authorization does not waive security review, test evidence, dependency checks, resource limits, or preservation of unrelated worktree changes. The live execution checklist is `docs/plans/coenx-canvas-first-interactive-simulation-TODO.md`.

---

## 23.1 Additional approved architecture decisions — 2026-12-12

### Session-scoped virtual filesystem sandbox

The agent must work inside a stable virtual filesystem that presents normal filesystem paths and supports ordinary file commands. It must not be a cosmetic working-directory change or an agent-side convention.

- Each agent task/session receives a distinct workspace root, with a host-backed directory or object-store-backed staging layer managed by DiveeOI.
- The sandbox exposes stable virtual mounts such as `/workspace` (read/write project source), `/inputs` (read-only attachments and supplied media), `/artifacts` (read/write generated screenshots, images, audio, video, `.coenx4` packages, reports, and tool outputs), `/docs` (read-only internal documentation), and `/tmp` (ephemeral scratch).
- Inputs and outputs from every supported tool are registered in the same artifact catalog, with stable artifact IDs, virtual paths, media type, byte size, SHA-256, source/tool, session, timestamps, and retention metadata. The agent sees virtual paths and IDs, never BunFS paths or host storage paths.
- Normal filesystem commands (for example `ls`, `find`, `grep`, `cat`, `mkdir`, `cp`, `mv`, and `rm`) execute inside the sandbox. File APIs and shell commands resolve against the same virtual workspace so they cannot disagree about where an artifact lives.
- On Linux, prefer a maintained OS isolation primitive such as Bubblewrap with user, mount, PID, and network namespaces. Bind only the read-only runtime/toolchain and the explicitly approved workspace mounts. Apply CPU, memory, PID, file-size, open-file, wall-clock, output, and storage quotas.
- Do not implement a home-grown syscall sandbox. If the required OS isolation primitive is unavailable or cannot be verified, fail closed for arbitrary shell execution and offer the confined virtual filesystem API instead. Never silently fall back to unrestricted host shell access.
- Resolve paths after normalization and enforce mount permissions at the filesystem boundary. Reject traversal, escaping symlinks, host absolute paths, device access, sockets, and unapproved mounts. Inputs and docs are read-only; output writes are quota-bound.
- The sandbox supervisor owns creation, teardown, cleanup, persistence, artifact registration, and recovery. A process crash must not orphan writable host mounts or leave a session able to access another session's files.
- The agent receives a built-in environment contract at session start describing every mount, its read/write rules, available commands, resource limits, artifact conventions, and how to find files. This is part of its environment/bootstrap context, not optional tribal knowledge.

### Integrated internal documentation and agent-development system

Documentation is a first-class built-in product capability, comparable to an IDE's integrated documentation browser and context attachment. It is not merely a pile of markdown files or a new tool the agent may or may not remember to call.

The first internal collections are:

1. **Coenx Video:** composition schema, `.coenx.ts` grammar, built-in APIs, scene graph, Canvas backends, input/accessibility, physics, determinism/replay, audio/media, packaging, verification, troubleshooting, and examples.
2. **Motion:** visual storytelling, pacing, timing, easing, transitions, camera language, composition, typography, layout, colors, shape systems, motion principles, educational explanation patterns, and reusable design recipes.
3. **DiveeOI:** app/runtime architecture, session setup, model/provider selection, voice/TTS, Targeted Learning and provenance, tools/plugins, context/memory, artifact handling, sandbox behavior, and agent orchestration.

Required system behavior:

- A built-in docs surface provides search, navigation, topic pages, API references, examples, related pages, version selection, and the ability to pin/attach relevant documentation to a task.
- The agent is automatically told which documentation collections are available and receives task-relevant references during bootstrap/planning. Docs must be discoverable and usable without relying on the agent to guess tool names.
- The sandbox mounts the same versioned docs read-only at `/docs`, so normal shell commands can inspect them. The integrated docs UI and agent context resolver use the same canonical source/index.
- Every docs page has stable IDs, product/version scope, source ownership, links, and a freshness/review status. Coenx language/API docs are generated or validated against the canonical schema and language registry to prevent invented APIs.
- The built-in agent development kit includes maintained system/bootstrap guidance, role profiles, task skills, plugin/tool contracts, slash commands, lifecycle hooks, examples, and test fixtures. Initial packs cover Coenx authoring, motion design, educational explainers, physics/interaction, asset/media workflows, verification/repair, and DiveeOI integration.
- Skills, plugins/tools, commands, and hooks must be capability-aware, versioned, testable, and generated/reconciled from canonical declarations where possible. No stale duplicate tool truth.
- Keep the documentation product, agent instructions, prompts, skill implementations, plugins, command definitions, hooks, and verification traces internal to DiveeOI for now. Do not place them in the public `.coenx4` package, public package index, or public artifact metadata. The public package contains only the minimal runtime loader information already approved in S14.
- The same internal docs/agent setup must be used by the in-app agent and supported development workflows. Do not create a separate disconnected prompt pack that drifts from the shipped runtime.

### First-release runtime decision

Use the simplest architecture that satisfies the approved safety and product requirements: restricted Coenx AST execution for normal project behavior, trusted Rust sidecar for measured native engine work, and the OS-backed filesystem sandbox for shell/tool isolation. Do not add custom WASM modules or a second user-code runtime in v1. Revisit WASM only when a concrete extension use case justifies its dependency, testing, and maintenance cost.

---

# 24. Research references

The following references informed the engineering proposals. They support the trade-offs; they do not automatically select a library or prove Coenx-specific performance.

### Physics engines and determinism

- [Rapier: About the physics engine](https://www.rapier.rs/docs/) — Rust 2D/3D engine, rigid-body collision/forces, joints, sensors/contact events, snapshots, JavaScript bindings, optional determinism; Apache-2.0.
- [Rapier JavaScript: Getting started](https://rapier.rs/docs/user_guides/templates/getting_started_js/) — official WebAssembly-based JS package initialization and 2D/3D examples.
- [Rapier JavaScript: Determinism](https://rapier.rs/docs/user_guides/javascript/determinism/) — cross-platform deterministic build requirements and the importance of identical initialization/order and deterministic inputs.
- [Rapier JavaScript: Serialization](https://rapier.rs/docs/user_guides/javascript/serialization/) — world snapshot and restoration.
- [Rapier deterministic 2D package](https://www.npmjs.com/package/@dimforge/rapier2d-deterministic) and [deterministic 3D package](https://www.npmjs.com/package/@dimforge/rapier3d-deterministic) — package variants and documented trade-off between cross-platform determinism and optimization.
- [Box2D 3.1 Simulation](https://box2d.org/documentation/md_simulation.html) — fixed timestep/substeps, bodies, contacts, joints, events, sleeping, CCD/TOI, and determinism details.
- [Box2D FAQ](https://box2d.org/documentation/md_questions.html) — limits and determinism discussion; useful reminder that even a mature rigid-body engine has scope boundaries.
- [Gaffer on Games: Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/) — fixed-step accumulator, render interpolation, and overload/“spiral of death” discussion.

### Canvas, accessibility, and browser execution

- [WHATWG HTML Standard: Canvas](https://html.spec.whatwg.org/multipage/canvas.html) — Canvas fallback content, one-to-one mapping from interactive regions to focusable areas, and recommendation to use native input/textarea/contenteditable for text editing rather than reimplementing those facilities in Canvas.
- [MDN: OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas) — worker-based rendering and transfer of a canvas to an OffscreenCanvas.
- [Playwright: Vision Mode](https://playwright.dev/agent-cli/vision-mode) — screenshots and coordinate-based pointer actions for Canvas apps and other elements not exposed as ordinary accessibility-tree nodes.
- [WebGPU feature support](https://web-platform-dx.github.io/web-features-explorer/features/webgpu/) — browser support status; supports keeping WebGPU optional rather than mandatory.

### Agent generation, feedback, and repair research

- [Self-Refine (NeurIPS 2023)](https://proceedings.neurips.cc/paper_files/paper/2023/file/91edff07232fb1b55a505a9e9f6c0ff3-Paper-Conference.pdf) — iterative generation, feedback, and revision; motivates bounded refinement but does not make the same model a reliable correctness oracle.
- [CRITIC (ICLR 2024)](https://proceedings.iclr.cc/paper_files/paper/2024/hash/fef126561bbf9d4467dbb8d27334b8fe-Abstract-Conference.html) — tool-interactive external checking followed by revision.
- [AlphaCodium (2024)](https://arxiv.org/abs/2401.08500) — test-based multi-stage code generation and iterative refinement.
- [SWE-agent (NeurIPS 2024)](https://papers.nips.cc/paper_files/paper/2024/hash/5a7c947568c1b1328ccc5230172e1e7c-Abstract-Conference.html) — shows the importance of a well-designed agent/computer interface for navigating, editing, and testing work.
- [AgentBench (ICLR 2024)](https://proceedings.iclr.cc/paper_files/paper/2024/hash/e9df36b21ff4ee211a8b71ee8b7e9f57-Abstract-Conference.html) — evaluation of agents in interactive environments; identifies long-horizon reasoning, decisions, and instruction following as failure points.
- [To Run or Not to Run: Cost-Effectiveness of Code Execution in LLM-Based Program Repair (ISSTA 2026)](https://arxiv.org/abs/2606.26978) — empirical work on when test execution helps program repair and why validation should be staged and budgeted rather than run indiscriminately.

**Research access date:** 2026-12-10. Review decisions were updated 2026-12-11. Package versions, browser support, and external library APIs must be rechecked at implementation time before dependencies are pinned.

---

# Review revision notes — 2026-12-11

This revision records the user's review responses and 2026-12-12 consolidated implementation authorization in one source of truth. Main decisions and approved additions:

- WebGL2 is now the preferred/default renderer on capable machines; Canvas2D remains the required fallback; WebGPU is a later optional backend.
- Input is event-driven and centrally routed. Hidden semantic/focus bridges and native text input are support mechanisms, not the default visual control implementation.
- The Rust sidecar is trusted engine infrastructure; it is not a sandbox for arbitrary generated code. A bounded Coenx AST is the first-release behavior model; custom WASM is deferred.
- Rapier is the leading physics prototype; Box2D 3.1 is a benchmark comparator only, not a planned second production engine.
- Simulation correctness takes priority over silently dropping ticks, while rendering quality can degrade independently to preserve interface responsiveness.
- The agent authors an internal storyboard and deterministic input stack. The first product workflow prioritizes education, explanations, and interactive student learning without forcing ordinary users to approve every internal design choice.
- A hierarchical evidence-backed objective/TODO system is required, with smart, semantic, semi-manual, and manual operating profiles.
- `.coenx4` becomes a fast renderable composition package. Interactive physics is live, shaders are lazy, and expensive MP4/frame/physics baking is not part of normal package creation.
- The DiveeOI app viewer mounts the shared Coenx runtime directly. A standalone HTML bootstrap is only for standalone playback. Public package metadata is minimal; private verification/evidence stays in the app/session.
- The app-to-agent event bridge is explicit and schema-validated. The agent can inspect scene/debug state on demand, without continuous raw event forwarding.
- Artifact storage must use workspace/session storage abstractions; BunFS paths must never leak into agent-facing results.
- Initial reference hardware tiers and engineering-owned manual testing requirements were added.

# 26. Closing note

The proposed end state is not “the agent writes a clever HTML player.” It is:

**A typed Coenx scene graph → Canvas-first runtime → deterministic physics and interaction system → independent execution tests → bounded automatic repair or agent rewrite → verified package.**

The main architectural rule is simple: the generator is allowed to make mistakes; the engine is not allowed to hide them. If Coenx cannot prove a required property, it must say so and keep the artifact out of the verified/published state.
