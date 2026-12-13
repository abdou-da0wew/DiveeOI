# Coenx renderer, input, physics capability and unit contract

**Document ID:** COX-RENDER-001  
**Contract version:** 1.0.0  
**Tracker item:** COX-1.6  
**Status:** Engineering specification  
**Reviewed:** 2026-12-13

## 1. Purpose

Define one backend-neutral meaning for stage coordinates, transforms, time, input, physics quantities and feature capability across Canvas2D, WebGL2, static rendering, native Cairo and future renderers. A renderer must never claim a feature it cannot implement, approximate deterministically, or reject explicitly.

This contract defines target semantics and requires a compatibility adapter for the existing schema where it uses implicit or undocumented units. It does not claim that WebGL2 or complete rigid-body physics is already implemented.

## 2. Coordinate spaces

Coenx has distinct coordinate spaces; APIs and serialized fields must identify which one they use.

### 2.1 Stage space

- Stage coordinates are logical composition units, independent of CSS pixels, device-pixel ratio and physical screen pixels.
- The stage origin is the top-left corner.
- +X points right; +Y points down.
- Stage width and height are positive finite values.
- For the common 2D baseline, the authoring default maps one logical stage unit to one design pixel at the declared composition resolution. The player may scale the stage to fit the viewport without changing composition coordinates.
- Pointer coordinates are transformed from client/viewport coordinates into stage coordinates before event dispatch.
- Hit testing uses the same transforms and clipping rules as drawing.
- CSS viewport size and device pixel ratio never become authoritative physics dimensions.

### 2.2 World space

- The 2D physics world uses +X right and +Y up, a right-handed mathematical plane, and metres as the physical length unit.
- Stage/world conversion is explicit through a composition physics scale. It is not inferred from device pixels or viewport CSS dimensions.
- The default scale is 100 stage units per metre for a 1920x1080 design canvas; projects may set a different positive finite scale in a versioned physics configuration.
- 3D world space is right-handed, +X right, +Y up, +Z toward the viewer. Camera/view transforms are explicit and do not redefine physics axes.
- A 2D stage Y-down coordinate is converted to 2D world Y-up by the declared mapping; an implementation must not silently flip only drawing or only hit testing.

### 2.3 Transform order

The authoritative transform composition order is:
1. node local translation;
2. node local rotation;
3. node local scale;
4. parent/world transform;
5. camera/view projection for 3D;
6. renderer viewport transform.

The exact current implementation must be inspected and adapted explicitly where it differs. Hit testing, physics body transforms and rendered transforms must agree.

## 3. Units

All values must be finite. Units are part of the schema contract and are not inferred from field names.

| Quantity | Authoring/API unit | Internal/physics unit | Constraints |
|---|---|---|---|
| Stage position/size | logical stage units | converted world coordinates | finite; dimensions > 0 |
| 2D/3D physical position | metres | metres | finite |
| Time in compositions | frames at declared fps | integer frame index | frame index >= 0 |
| Physics step time | seconds | seconds | fixed timestep, positive |
| FPS | frames/second | frames/second | finite, positive and bounded |
| Angle in authored 2D transforms | degrees | radians | finite, normalized only for display |
| Angular velocity | radians/second | radians/second | finite |
| Mass | kilograms | kilograms | > 0 for dynamic bodies |
| Density 2D | kg/m² | kg/m² | >= 0 |
| Density 3D | kg/m³ | kg/m³ | >= 0 |
| Linear velocity | metres/second | metres/second | finite |
| Linear acceleration/gravity | metres/second² | metres/second² | finite |
| Force | newtons | newtons | finite |
| Impulse | newton-seconds | newton-seconds | finite |
| Torque | newton-metres | newton-metres | finite |
| Friction | dimensionless coefficient | engine coefficient | >= 0; engine range validated |
| Restitution | coefficient | engine coefficient | [0,1] |
| Damping | inverse seconds or engine-defined dimensionless coefficient | normalized adapter | exact schema declares selected convention |
| Audio time | composition frames or seconds with explicit clock domain | sample frames | sample rate and timeline mapping declared |
| Color | sRGB or declared color space | renderer working space | explicit conversion, alpha in [0,1] |

The first implementation must reconcile existing field semantics with this table and introduce versioned migration if the old field used a different convention. Do not relabel old values without conversion.

## 4. Time and deterministic update loop

- The composition timeline is frame-based. A composition declares frames per second and total duration.
- Animation evaluation uses integer frame indices and deterministic interpolation rules.
- Physics uses a fixed simulation timestep independent from render FPS.
- Default initial physics rate: 60 Hz. The runtime may use 120 Hz or bounded substeps only when the scene declares a requirement and capability policy permits it.
- A bounded accumulator converts elapsed wall time into fixed physics steps. It caps catch-up work per render frame; over-budget behavior is deterministic and observable.
- Render interpolation reads the prior/current authoritative physics snapshots. Interpolated output never writes back to the physics world.
- Wall-clock timers, Date.now, requestAnimationFrame time and asynchronous callback order are not authoritative simulation inputs.
- Replay stores quantized/timestamped input at the physics tick boundary, deterministic seed, world snapshot and engine/build identity.

## 5. Input contract

Input events have versioned schemas and stable ordering.

### Pointer and touch
- Pointer position is expressed in stage space after viewport-to-stage conversion.
- Events include pointer ID, pointer type, button/buttons, stage position, pressure where supported, modifiers and monotonic input sequence.
- Drag begins only after a declared threshold or explicit pointer-down action.
- Pointer capture and cancel/lost-capture events are explicit.
- Touch gestures do not silently synthesize mouse gestures without the configured compatibility adapter.
- Hit test follows the exact draw order, transforms, visibility and clipping contract.

### Keyboard
- Key events identify physical/code and logical/key values separately, include modifiers and repeat/composition state.
- Text entry and IME composition are distinct from raw key events.
- Focus order and focus ownership are stable and accessible.
- Browser key repeat timing is not used for deterministic physics unless normalized into explicit input events.

### Gamepad and accessibility
- Gamepad axes/buttons are normalized to documented ranges.
- Accessibility actions enter through the same typed input dispatch, with source identity retained.
- Every interactive control exposes keyboard/focus behavior consistent with its HTML semantics.

### Event ordering

All input is stamped with a monotonic sequence and mapped to a target simulation tick. When multiple events target the same tick, ordering is:
1. original input sequence;
2. pointer/key/gamepad event subtype stable ordinal;
3. declared action list order.

No renderer worker scheduling or Promise completion order may reorder events.

## 6. Physics contract

The first physics milestone is bounded rigid-body 2D. 3D is designed into the model, but ships after 2D correctness and parity gates. Soft bodies, cloth, fluids, destruction and granular materials are separate feature families.

### 2D body types
- dynamic, static and kinematic;
- circle, box, capsule, convex polygon, segment/chain and bounded compound colliders where supported;
- mass/density, velocity, damping, gravity scale, friction, restitution and fixed rotation;
- force, impulse, torque, motors, typed constraints/joints;
- broadphase/narrow-phase contact detection and stable manifolds;
- begin/end contact events, sensors, collision filters;
- sleeping/waking, CCD/TOI where a capability is declared required;
- ray/shape queries, pointer joints and debug drawing.

### 3D model readiness
- dynamic/static/kinematic rigid bodies;
- sphere, cuboid, capsule and declared engine-supported shapes;
- mass/density, velocity, material response, force/impulse/torque and constraints;
- contact/intersection events, collision groups, ray/shape queries, sleeping and CCD where available.
- The runtime must report which 3D subset is implemented; model types do not imply engine capability.

### Physics diagnostics
Expose step count, body/collider count, contact count, solver time, dropped/over-budget state, engine identity/build, deterministic profile and snapshot compatibility.

## 7. Renderer capability model

A renderer advertises capabilities by exact feature identifier. Each capability entry includes:
- renderer ID and version;
- feature ID and feature schema version;
- status;
- quality/limit profile;
- known limitations and fallback behavior;
- deterministic behavior claim;
- required extensions/hardware/browser support;
- conformance suite version.

Status vocabulary:
- available: implemented and passing the current conformance suite;
- partial: implemented with explicit limitations;
- experimental: implemented but not production-conformant;
- planned: design exists, no claim of implementation;
- deferred: intentionally excluded from the current delivery scope;
- unavailable: cannot be provided on this platform/runtime.

Unsupported is a negative capability result, not a synonym for deferred/planned. A capability must not be marked available because its TypeScript type exists.

### Target renderer matrix

| Renderer | Purpose | Required behavior |
|---|---|---|
| Canvas2D | guaranteed compatibility/low-resource path | complete declared 2D baseline and semantic parity |
| WebGL2 | normal accelerated interactive renderer when available and healthy | same scene/evaluation/input semantics as Canvas2D |
| WebGPU | later optional optimization | feature-gated; never required for baseline playback |
| Static SVG | vector preview and static export | only its explicitly declared feature subset |
| Native Cairo | MP4/static frame production path | same authoritative frame evaluation; bounded output |
| Interactive SVG | compatibility renderer where supported | explicit subset, including its video-node limitation |

The runtime planner chooses based on declared requirements, device capabilities and measured health/performance. It must not claim WebGL2 is faster on every device.

## 8. Fallback rules

- Fallback preserves semantic meaning.
- If a required feature is unavailable, the planner fails with a structured diagnostic rather than silently dropping it.
- An optional feature may use a documented approximation only if the composition declares that approximation acceptable.
- The chosen backend, feature matrix and any approximation are included in private verification output.
- GPU context loss triggers deterministic recovery/replay from a known state; if recovery cannot preserve semantics, stop and report failure.

## 9. Conformance requirements

Test:
- coordinate round trips including non-1 device pixel ratio, resize and letterboxing;
- matching draw/hit-test/physics transforms;
- units and legacy value conversions;
- frame timing and fixed-step accumulator determinism;
- pointer/key ordering, pointer capture and drag;
- keyboard focus and text/IME behavior;
- 2D collisions, sensors, CCD, sleeping, joints and raycasts;
- snapshot/restore/replay;
- every claimed renderer feature across the declared browser/device matrix;
- capability rejection for unknown/required unsupported features;
- fallback parity or fail-closed behavior.

**COX-1.6 completion boundary:** capability and unit contract specified. Renderer/physics feature implementation and automated parity suites remain later execution tasks.
