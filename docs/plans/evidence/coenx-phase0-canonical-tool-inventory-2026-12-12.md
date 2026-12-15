# Coenx Phase 0 — canonical tool, skill, and capability inventory

**Captured:** 2026-12-12 12:50 EET
**Repository:** `/home/ababado/DiveeOI-ai-learning-update`
**Branch:** `task/voice-browser-e2e`

## Executive result

The repository has two active Coenx tool registries, not one interchangeable catalogue. They serve different execution paths, overlap on five tool names, and expose different schemas. The previous `docs/coenx-video.md` description omitted one registry, understated the session-runner tool set, listed only a subset of skills, and described active preview/inspect/export tools as future integration work. Several server-agent tool descriptions also directed agents to DB-only `preview` and `reference` tools. The docs and server-agent descriptions have now been reconciled to the observed registrations.

## Active tool registration surfaces

### Session-runner built-ins

- Runtime composition: `packages/db/src/location-layer.ts` composes `BuiltInTools.locationLayer`.
- Built-in registration: `packages/db/src/tool/builtins.ts`.
- Coenx modules: `coenx-video.ts`, `coenx-video-inspect.ts`, `coenx-video-render.ts`, `coenx-video-pack.ts`, `coenx-video-lesson.ts`.
- Registered tools (9):
  - `coenx_video_capabilities`
  - `coenx_video_validate`
  - `coenx_video_inspect`
  - `coenx_video_reference`
  - `coenx_video_preview`
  - `coenx_video_export`
  - `coenx_video_pack`
  - `coenx_video_validate_container`
  - `coenx_video_lesson`
- These use the DB `Tool.make` / `Tools.Service.register` contract. Examples of distinct schemas: validate and preview accept `format` + `source` with optional styles/script; preview also accepts frame indices and a max dimension; export and pack accept an output path; reference accepts a bounded topic; container validation accepts a container path.

### Server agent registry

- Runtime registration: `packages/server/src/tool/registry.ts` explicitly imports and initializes the Coenx tools.
- Implementations and schemas: `packages/server/src/tool/coenx-video.ts`.
- Registered tools (10):
  - `coenx_video_capabilities`
  - `coenx_video_validate`
  - `coenx_video_export`
  - `coenx_video_pack`
  - `coenx_video_lesson`
  - `coenx_video_make_audio`
  - `coenx_video_check_frame`
  - `coenx_video_check_video`
  - `coenx_video_check_audio`
  - `coenx_video_verify`
- These use the server `Tool.define` / `Tool.init` contract. Their schemas are not interchangeable with the session-runner DB schemas; for example, server authoring parameters use CML/CSS/JS fields and the server export/pack tools use their own filename/format/profile/lesson fields.

### Overlap and surface-specific tools

The two surfaces share five names: `capabilities`, `validate`, `export`, `pack`, and `lesson`. Sharing a name does not imply identical schema or behavior.

- Session-runner only: `inspect`, `reference`, `preview`, `validate_container`.
- Server-agent only: `make_audio`, `check_frame`, `check_video`, `check_audio`, `verify`.

`COENX_TOOLS` is exported from the server implementation module, but the active server registry manually initializes each tool rather than consuming the array. That is a duplicate registration list and a source-of-truth drift risk. Both registry surfaces are wired into active runtime composition; neither should be deleted or merged solely because names overlap.

## Skills and prompts

- Workspace skill mirror: `.agents/skills/` contains 20 `SKILL.md` files.
- Bundled skill source: `packages/db/src/plugin/skill/bundled/coenx-video/index.ts` defines 20 bundled skill entries.
- `.agents/skills/README.md` previously said 19; corrected to 20.
- `docs/coenx-video.md` previously listed only seven skill groups; corrected to the full 20-skill inventory.
- Learning grounding prompts and prompt rules reference `coenx_video_lesson`, which exists in both active registries and is on the Targeted Learning allowlist.
- No Coenx-specific LSP metadata registration was found in the searched `packages/server/src/lsp` and `packages/db/src/lsp` paths. Do not claim LSP integration is complete based on the tool registries alone.

## Capability source of truth

`packages/coenx-video/src/capabilities.ts` is the code-backed capability matrix (`schemaVersion: 1`, composition version 1):

- Four renderer records: `static-svg`, `native-cairo`, `interactive-canvas`, `interactive-svg`. All currently report `available` and CPU acceleration.
- Thirteen feature records: custom fonts, video nodes, animated GIF, external media sources, reusable paths, clip paths, linear/radial gradients, paint resources, interactions, masks, filter effects and GPU 3D.
- Feature support values are `supported`, `partial` and `unsupported` per renderer.
- GPU 3D is `planned`; `gpu-3d` is unsupported on all current renderers. Current 3D is deterministic CPU software projection with the documented feature/limitation set.
- Interactive Canvas filter effects are partial; interactive SVG video nodes are unsupported. CML authoring excludes `mesh3d`, while structured JSON/TypeScript composition authoring includes it.
- The current type model does not express the full `supported` / `experimental` / `deferred` / `unavailable` lifecycle. Renderer `available`, feature `supported`/`partial`/`unsupported`, and `threeD.gpu.status: planned` remain separate fields.

## Drift findings and corrections

1. `docs/coenx-video.md` described only the DB tools `capabilities` and `validate` as the canonical catalogue, then called preview/inspect/export future integration work. The active DB built-in layer already registers preview, inspect, reference and export, while the separate server registry registers its own ten tools. The doc now records both surfaces and their actual tool sets.
2. `docs/coenx-video.md` listed seven skill groups while the workspace mirror and bundled index each contain 20 skills. The doc and `.agents/skills/README.md` now state the actual count and inventory.
3. Server-agent capability/validate/export descriptions referred to `coenx_video_preview` and `coenx_video_reference`, which are not registered in that server-agent surface. They now direct to `coenx_video_check_frame` and the project style skills/docs, and explicitly distinguish the session-runner-only tools.
4. The exported server `COENX_TOOLS` array is not used by the active registry, which manually lists the tools. This duplicate list remains an implementation drift risk.
5. The DB and server registries share names with different schemas. They must remain surface-qualified until a deliberate migration/convergence decision is implemented.

## Reconciliation rules recorded

- `COENX_VIDEO_CAPABILITIES` is the feature-support source of truth.
- Each live registration surface is a separate API contract; names must be surface-qualified where schemas differ.
- Tool names and schemas come from actual registration code, not stale prompt prose or unused exports.
- Workspace skill mirrors and bundled `COENX_VIDEO_SKILLS` must be synchronized in the same change.
- Docs, tool descriptions, skills, examples and any future LSP metadata must be updated together with registry/schema/capability changes.
- `packages/server/test/tool/coenx-video-inventory.test.ts` now enforces server definitions/manual registration/`COENX_TOOLS` alignment, DB registry names vs docs, workspace vs bundled skill names/count, and absence of stale server-only preview/reference instructions. Schema-signature generation and future LSP metadata synchronization still need dedicated coverage.

## COX-0.4 status

- COX-0.4.1 through COX-0.4.4: inspection, comparison, inventory and stale-reference identification are complete.
- COX-0.4.5 remains open until schema-signature and future LSP metadata generation/reconciliation are covered. The tool-name, registry, docs and skill drift guard is now automated.
