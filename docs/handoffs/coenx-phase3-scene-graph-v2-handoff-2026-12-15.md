# Coenx continuation handoff — 2026-12-15

**Repository:** /home/ababado/DiveeOI-ai-learning-update
**Branch:** task/voice-browser-e2e
**Current execution phase:** Phase 3 — core schema and scene graph v2
**Latest completed task:** COX-3.2 — hierarchical groups and reusable prefabs (model/resolver deliverable)
**Next task:** COX-3.3 — constraints, physics bodies/colliders/joints and verification metadata
**Authoritative context:** context.md
**Execution tracker:** docs/plans/coenx-canvas-first-interactive-simulation-TODO.md

## 1. Start here

Read in this order:

1. context.md
2. this handoff
3. docs/plans/coenx-canvas-first-interactive-simulation-plan.md
4. docs/plans/coenx-canvas-first-interactive-simulation-TODO.md
5. docs/plans/coenx-composition-v2-schema-and-migration-contract.md
6. docs/plans/coenx-hierarchical-groups-and-prefabs-v2.md
7. docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md
8. packages/coenx-video/AGENTS.md and .zcode-quality.md

The plan and tracker are authoritative. Do not infer runtime support from model types or tests that only exercise the structural resolver.

## 2. Reconstructed conversation and actual stopping point

The supplied HAR is the conversation 6b1eafca-5390-83ea-9f03-f4ce58ed9b80, titled “Reconstruct Chat Transcript”. The extraction bundle is stored outside the repository at:

/home/ababado/Junk/oai/chatgpt_web/6b1eafca-5390-83ea-9f03-f4ce58ed9b80/reconstructed-diveeoi-context/

It contains Markdown, TXT, HTML, RTF, JSON, JSONL, 40 Markdown chunks, separate tool-call and tool-result records, and progress notes. It merges the two captured conversation pages by message ID and timestamp. The export contains 4,243 unique message records, 3,989 visible records, 10 user prompts, 1,984 assistant tool-call messages and 1,962 tool results. Hidden reasoning payloads and HAR authentication/request headers were intentionally not exported.

The user’s underlying objective is not transcript formatting. It is to continue the approved Coenx Canvas-first interactive simulation / educational-video project phase by phase while preserving the repository and producing a complete handoff for future agents.

The HAR ends on 2026-12-14 at approximately 08:19 Africa/Cairo, during a review of Phase 2 tracker/context references after the Box2D 3.3.0 benchmark selection. The final captured action queried tracker rows, context counts and stale references. The live checkout had later commits through 08:33 on 2026-12-14, so the HAR is not a complete representation of the current checkout. Always trust current Git and files over a transcript claim.

## 3. Product objective

Deliver an interactive Canvas-first simulation and educational-video system, not merely an MP4 exporter. The approved roadmap covers:

- Versioned composition schema, a restricted authoring language and typed AST.
- Hierarchical scene graph, reusable prefabs and later constraints.
- Canvas2D fallback and WebGL2 acceleration with matching semantics.
- Centralized pointer/touch/stylus/keyboard/focus routing and hit testing.
- Deterministic rigid-body physics, input logs, snapshots, replay and browser/MP4 parity.
- Isolated command execution, session-scoped artifact storage and fail-closed verification.
- Internal documentation, agent skills, LSP, tools and developer workflows.
- Private verification evidence and atomic publication/rollback.

S01–S20 were approved. The stable COX task IDs and evidence gates in the tracker remain authoritative.

## 4. Current Git and preservation state

The live checkout was inspected before mutation:

- Branch: task/voice-browser-e2e.
- Base HEAD before this COX-3.2 continuation: 10fe5e021b0f40dd504c97076fc88bdb8613530e.
- .git/index.lock was absent.
- No staged changes were present.
- The prior recovery sequence from 2026-12-13 is recorded in context.md and /tmp/diveeoi-recovery-20261213/.
- A second safety snapshot for this continuation is at /tmp/diveeoi-resume-backup-20261215-001016/.

The new continuation backup contains the exact Git index, current porcelain status, tracked working-tree/index patches, HEAD and branch metadata, and all 570 files found under the pre-existing non-artifact untracked entries. A full relative-path and SHA-256 verification found 570/570 files with no missing, extra or hash-mismatched files. Subsequent Phase 3.2 edits are captured in checkpoint-phase3-2/ and its source hashes.

The 2.4 GB artifacts/ runtime-supplies directory was intentionally not copied again. Its file/size inventory is stored at artifacts.inventory.tsv in the backup directory. The previous verified archive remains documented in context.md. Do not stage or delete artifacts/.

Keep the Box2D upstream audit trees (.audit-box2d6 and .audit-box2d7) untracked unless an explicit artifact/document is intentionally selected for version control. Do not use git add -A or wildcard staging.

## 5. Phase status

- Phase 0: DONE (40 checked).
- Phase 1: DONE as specification deliverables (8 checked).
- Phase 2: DONE (COX-2.1 through COX-2.6 checked). Box2D 3.3.0 via box2d3-wasm 7.0.1 is the selected candidate for Phase 5 adapter integration. Box2D world snapshots remain experimental/version-bound; Rapier 2D remains the tested fallback.
- Phase 3: IN PROGRESS. COX-3.1 and COX-3.2 are checked. COX-3.3, COX-3.4 and COX-3.5 remain open.
- Phase 4: OPEN (7 tasks).
- Phase 5: OPEN (6 tasks).
- Phase 6: OPEN (12 tasks).
- Phase 7: OPEN (7 tasks).
- Phase 8: four items intentionally DEFERRED.
- Phase 9: OPEN (6 tasks).

Current tracker totals: 56 checked, 41 open, 4 deferred.

## 6. COX-3.2 implementation delivered

Files introduced or completed:

- packages/coenx-video/src/model/types-v2.ts
- packages/coenx-video/src/model/scene-graph-v2.ts
- packages/coenx-video/src/model/scene-graph-v2-validation.ts
- packages/coenx-video/src/model/scene-graph-v2-resource-validation.ts
- packages/coenx-video/src/model/scene-graph-v2-prefab-utils.ts
- packages/coenx-video/test/scene-graph-v2.test.ts
- packages/coenx-video/src/index.ts exports the v2 types and resolver.

Behavior:

- Recursive ordered groups with local transforms, opacity, visibility, z-index, clipping, masking and effects.
- Sibling-scoped node IDs and stable scene-local root-to-leaf addresses.
- Reusable prefab definitions and instances with typed primitive parameters and defaults.
- Binding targets can traverse groups but cannot reach into another nested prefab’s private internals.
- Prefab graph cycle and dependency-depth checks.
- Group tree, definition count, sibling count, declared-node and expanded-node bounds.
- Separate scene/prefab resource scopes for path, clip, mask and paint references.
- Shared bounded effect-chain validation for group and prefab-instance wrappers.
- Deterministic prefab expansion, copied templates and detached resolved objects.

Verification completed:

- Focused: 8 tests passed, 0 failed, 40 assertions.
- Entire Coenx package: 191 tests passed, 0 failed, 696 assertions across 29 files.
- Package typecheck: passed.
- Package lint: passed, zero errors. One unrelated existing warning remains: unused MOLECULES in scripts/bench-live-physics.ts.
- Prettier on changed TypeScript files and git diff --check: passed.

See docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md.

## 7. Explicit non-completions

COX-3.2 closes the schema/model/structural-validation/resolver deliverable. It does not mean the full product feature is available to users.

Still not implemented:

- Full v2 semantic composition validator for audio, assets/fonts, interactions, timeline actions, physics references, 3D data and render-profile constraints.
- COX-3.3 constraints, physics bodies/colliders/joints and private verification metadata.
- COX-3.4 CML and typed-builder parity.
- COX-3.5 version-1 frozen fixtures, explicit migration and round-trip/losslessness tests.
- Canvas/SVG/native renderer support for recursive groups, composed affine transforms and isolated group compositing.
- Hit testing, animation, interaction dispatch and accessibility against stable node addresses.
- MP4 export and packed .coenx4 player parity for nested groups and prefabs.
- Physics address mapping, snapshots/replay and browser/MP4 parity against the future v2 representation.

The group effect chain enforces parameter/chain bounds. Group offscreen pixel-budget validation must be done by the renderer after its bounds are known. Do not mark a later runtime task complete based only on the model tests.

## 8. Next task — COX-3.3

Proceed phase-by-phase; do not jump to Canvas rendering before Phase 3 is settled.

1. Re-read the approved plan sections for constraints, 2D/3D physics and verification metadata, and the schema/migration contract.
2. Inspect all current physics types in packages/coenx-video/src/model/types.ts and the existing validator, physics world, bake/export and interactive runtime reference boundaries.
3. Define v2 fields and address semantics for constraints, bodies, colliders, joints and verification metadata before implementation. Keep physics references path-addressed; do not assume root-level globally unique node strings.
4. Separate authoring data from private verification records. Do not put prompts, user/session identifiers, host paths or internal trace material into public .coenx4 metadata.
5. Add structural and semantic validation with bounded counts/ranges; reject dangling references and unsupported combinations.
6. Add tests for groups, nested prefab instances, duplicate addresses, missing bodies/colliders/joints, invalid references, physics-only nodes and verification metadata privacy.
7. Write evidence and update the tracker only after exact tests and acceptance criteria pass.

After COX-3.3, complete COX-3.4 and COX-3.5 before starting Phase 4.

## 9. Working rules

- Read .zcode-quality.md before any code edit. Keep every source module under 300 lines.
- Follow packages/coenx-video/AGENTS.md.
- Use Bun; do not introduce npm/pnpm workflows.
- Use Prettier for formatting; keep Oxlint/typecheck clean.
- Preserve existing user and parallel-agent work. No reset, clean, force checkout, blanket staging or bulk formatter.
- Check free memory and uptime before long/heavy test runs.
- Do not claim browser behavior from unit tests. Use the exact packed package and browser/app endpoint for runtime tasks.
- Commit coherent task-sized changesets after verification. Ensure Git author is Abdou, not an AI identity.
