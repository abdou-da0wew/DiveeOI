# Plans Index

Single index of every plan / roadmap / historical design document in the repo, separating live from
superseded material. Created 2026-11-22 (TODO.md §8) to implement the 2026-10-31 audit
recommendation ([`docs/audit/2026-10-31-comprehensive-findings.md`](../audit/2026-10-31-comprehensive-findings.md) §6:
"No single top-level index distinguishes live from superseded plans. Recommend a `docs/plans/INDEX.md`
or an archive subfolder") — both halves of the recommendation are done: this index plus
`docs/plans/archive/`.

**Status vocabulary**

- **LIVE** — still the authoritative reference for open work; keep updated.
- **SUPERSEDED** — implemented, replaced, or explicitly stamped historical; kept as a record, not a status report.
- **UNBUILT-ROADMAP** — implementation-grade plan for work that has not been built.
- **ARCHIVED** — point-in-time snapshot moved out of the way; read-only history.

**Archive note:** the root `.draft-01.md` … `.draft-09.md` architecture snapshots were moved to
[`docs/plans/archive/`](archive/) on **2026-11-22** (plain `mv`, uncommitted working-tree rename), per the
2026-10-31 audit recommendation quoted above. `.draft-10-autonomous-agent.md` deliberately stays at the
repo root: TODO.md §9 treats it as the live unbuilt roadmap (it is also cross-referenced from
`docs/PROJECT_MAP.md`).

## Index

| Path | One-line description | Status | Last touched | Evidence for status |
|---|---|---|---|---|
| `plans/MemoryPlan/MEMORY_IMPLEMENTATION_PLAN.md` | Zettelkasten-style memory system (`@diveeoi/memory`) implementation plan | LIVE | 2026-10-30 (51ccd85) | Header "Status refresh — 2026-10-30"; package exists (`packages/memory/`); TODO.md §5 memory items still route open verification work here |
| `plans/MemoryPlan/MEMORY_SERVER_INTEGRATION_PLAN.md` | Memory↔server integration status + pending-validation checklist | LIVE | 2026-10-30 (51ccd85) | "Last reviewed: 2026-10-30"; TODO.md §5 consolidation decision explicitly cites it (`TODO.md:126`); integration verification list is still open |
| `plans/MemoryPlan/MEMORY_REVIEW_1.md` | Memory package code review — algorithmic & correctness | SUPERSEDED | 2026-10-30 (51ccd85) | Header stamps it "Historical review snapshot … not all revalidated"; TODO.md §5 asks for a re-check against current source before trusting findings |
| `plans/MemoryPlan/MEMORY_REVIEW_2.md` | Memory package architecture review (layer composition etc.) | SUPERSEDED | 2026-10-30 (51ccd85) | Same "Historical review snapshot" header; kept as record |
| `plans/MemoryPlan/MEMORY_REVIEW_3.md` | Memory package security & reliability review (path traversal, injection, non-atomic merges) | SUPERSEDED | 2026-10-30 (51ccd85) | Same "Historical review snapshot" header; TODO.md §5 explicitly re-checks these criticals against current source |
| `plans/MigrateBranding/CHANGES_TO_PORT.md` | opencode-source → DiveeOI port change log (module-by-module port mapping) | SUPERSEDED | 2026-08-07 (c00ba49) | Fork/port is long complete; `docs/PROJECT_MAP.md:17` cites it as the historical "fork port log" |
| `plans/Optimization_1.0/OPTIMIZATION_PLAN.md` | Adaptive-resource optimization design/rollout plan | SUPERSEDED | 2026-10-30 (51ccd85) | Own header: "original design/rollout plan, not a current completion ledger … See `docs/optimization.md` for current implementation context"; still cross-linked from `docs/architecture.md` + `docs/optimization.md` |
| `plans/fix-InstanceRef_Startup_capture_plus_traceInteg/PLAN.md` | Bug-fix plan: InstanceRef startup capture + tracer integration | SUPERSEDED | 2026-08-07 (c00ba49; fix landed 2026-07-11, 892e6d4) | Fix is in the code: `packages/server/src/session/prompt.ts:2014` (`ensureInstanceRef` prefers a live `InstanceRef`, falls back only when absent) |
| docs/plans/coenx-canvas-first-interactive-simulation-plan.md | Approved Canvas-first interactive simulation architecture, agent workflow, filesystem sandbox, internal docs system, verification, and release plan | LIVE | 2026-12-12 | S01-S20 approved; implementation authorization recorded; execution tracker linked below |
| docs/plans/coenx-canvas-first-interactive-simulation-TODO.md | Hierarchical execution tracker for the approved Coenx plan, with stable task IDs and evidence gates | LIVE | 2026-12-16 | Phases 0–3 accepted; Phase 4 is next; current counts are 59 checked / 38 open / 4 deferred |
| `docs/plans/evidence/coenx-phase2-physics-fixtures-2026-12-13.md` | Engine-independent physics fixture corpus v1, schema, repeatability tests, candidate compatibility notes | LIVE EVIDENCE | 2026-12-13 | COX-2.1 fixture suite: 8 scenarios, 7 tests, 38 assertions; candidate comparison and selection now complete |
| `docs/plans/evidence/coenx-phase2-physics-benchmark-2026-12-14.md` | Five-candidate, five-round process-isolated physics matrix covering current custom, Rapier 2D/3D, Box2D 3.1 and current Box2D 3.3 | LIVE EVIDENCE | 2026-12-14 | COX-2.2/2.3 passed; Box2D 3.3.0 leads external 2D fixtures and native snapshots pass |
| `docs/plans/evidence/coenx-phase2-renderer-parity-2026-12-14.md` | Live Bun/browser/packaged-player/decoded-MP4 2D physics parity, including collision slop correction | LIVE EVIDENCE | 2026-12-14 | COX-2.4 passed: numeric sim paths match to 9 decimals; browser/MP4 pixel-centroid error bounded to 1.25 px |
| `docs/plans/evidence/coenx-phase2-dependency-review-2026-12-14.md` | Exact physics pins, source commits, license files, npm audit, determinism guarantees and mandatory upgrade policy | LIVE EVIDENCE | 2026-12-14 | COX-2.5 passed; 0 npm advisories; Box2D snapshot format flagged experimental and version-bound |
| `docs/plans/evidence/coenx-phase2-engine-selection-2026-12-14.md` | Canonical 2D engine decision with benchmark rationale, Rapier fallback and production integration boundaries | LIVE EVIDENCE | 2026-12-14 | COX-2.6 passed: Box2D 3.3.0 / wrapper 7.0.1 selected for Phase 5 integration |
| `docs/plans/coenx-composition-v2-schema-and-migration-contract.md` | Versioned composition schema v2, pure v1 migration boundary, container/CML version separation, ingress inventory and migration rollout/test gates | LIVE PLAN | 2026-12-15 | COX-3.1 and COX-3.2 are complete; COX-3.3 constraint/physics/verification schema is WIP and not yet accepted; see current WIP checkpoint |
| `docs/plans/coenx-video-renderer-roadmap.md` | Coenx video renderer + AI tooling roadmap (WP1–WP8, gates, decision log) | LIVE | 2026-11-21 (c0951df) | Self-declared "Active, living implementation plan"; TODO.md §3 names it an authoritative source; referenced by `docs/handoffs/coenx-video-renderer-handoff-2026-11-21.md` |
| `docs/plans/archive/.draft-01-server-core.md` … `.draft-08-app-effects-profiler.md` | Point-in-time architecture read-snapshots (server core, session/LLM/config, DB/memory/API, memory service/app shell, theme/MCP, permission/LayerNode, prompt loop, app-state/profiler) | ARCHIVED | 2026-09-19 (24080a5; `.draft-03` got an incidental one-line refresh 2026-11-07, 22e132d) | Code-reading snapshots, not plans; superseded by the source tree, `docs/PROJECT_MAP.md` and `docs/architecture.md`; no live cross-references |
| `docs/plans/archive/.draft-09-optimization.md` | Optimization-system write-up (pre-implementation draft of the adaptive stack) | ARCHIVED | 2026-10-30 (51ccd85) | Self-stamped: "Historical pre-implementation draft … use `docs/optimization.md` and the source tree for current behavior" |
| `.draft-10-autonomous-agent.md` (repo root — intentionally **not** archived) | Autonomous-agent program v2 (P0–P11: linktree anchor memory, model-fallback rotation, watchdog, restartable agent tasks, machine tools, access surfaces, prompt rewrite) | UNBUILT-ROADMAP | 2026-09-22 (6008471; "Verified against the codebase 2026-09-21") | TODO.md §9 lists it as planned-but-unbuilt: "the roadmap itself has no execution record"; some fragments (SSH REPL listener, `agent_task` tables) landed independently |

**Maintenance rule:** when a plan's status changes (implemented / abandoned / superseded), update its
row here in the same change that updates the plan. New plan docs go in `plans/` or `docs/plans/` and
get a row on creation.

**Related:** `skills/README.md` documents the `skills/hyperframes-*` vendored skill suite (external
`npx hyperframes` ecosystem content, not wired into the product).

- [Coenx authoring language v1 grammar and AST contract](coenx-language-grammar-ast-v1.md) — COX-1.4 design specification.
- [Coenx schema and runtime ABI evolution contract](coenx-schema-abi-evolution-v1.md) — COX-1.5 schema axes, compatibility, migration and conformance policy.
- [Coenx renderer, input, physics capability and unit contract](coenx-renderer-input-physics-contract-v1.md) — COX-1.6 coordinate spaces, units, fixed-step timing, input ordering and renderer capability vocabulary.
- [Coenx sandbox threat model and platform/process contract](coenx-sandbox-threat-model-platform-contract-v1.md) — COX-1.7 security boundaries, mounts, quotas, process limits, platform support and failure policy.
- [Coenx internal agent-development and private-data boundary](coenx-agent-development-private-boundary-v1.md) — COX-1.8 architecture, source-of-truth graph, roles, generated metadata and public/private serialization.
| docs/plans/coenx-hierarchical-groups-and-prefabs-v2.md | Composition v2 recursive scene graph, local group transforms/compositing, typed reusable prefabs and resolver limits | LIVE PLAN | 2026-12-15 | COX-3.2 model/resolver deliverable implemented; runtime consumers remain Phase 4/5 |
| docs/plans/evidence/coenx-phase3-scene-graph-v2-2026-12-15.md | COX-3.2 scene graph model, scoped resources, validation, prefab expansion and verification evidence | LIVE EVIDENCE | 2026-12-15 | COX-3.2 acceptance evidence: 8 focused tests / 40 assertions; 191 package tests / 696 assertions; typecheck and lint pass |
| `docs/plans/evidence/coenx-phase3-cox33-schema-validation-wip-2026-12-15.md` | Historical COX-3.3 schema/validation in-progress checkpoint; superseded by final Phase 3 acceptance | SUPERSEDED | 2026-12-16 | Retained as point-in-time WIP evidence; see the final Phase 3 acceptance report below |
| `docs/plans/coenx-composition-v2-schema-and-migration-contract.md` | Composition V2 schema, compatibility axes, ingress normalization and deterministic V1 migration contract | LIVE CONTRACT | 2026-12-16 | COX-3.1/3.3/3.5 field mapping and migration acceptance boundaries |
| `docs/plans/evidence/coenx-phase3-composition-v2-acceptance-2026-12-16.md` | Final COX-3.3/3.4/3.5 acceptance evidence, test matrix and explicit runtime compatibility limits | LIVE EVIDENCE | 2026-12-16 | Full Coenx 232 tests / 806 assertions; Coenx/server typechecks and DB-focused tests recorded |
| `docs/handoffs/coenx-phase3-composition-v2-handoff-2026-12-16.md` | Current operational continuation handoff after composition V2 migration acceptance | LIVE HANDOFF | 2026-12-16 | Phase 3 complete; Phase 4 next; no native V2 solver/renderer claim |
