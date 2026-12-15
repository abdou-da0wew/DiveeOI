# Coenx internal agent-development system and private-data boundary

**Document ID:** COX-AGENT-001  
**Contract version:** 1.0.0  
**Tracker item:** COX-1.8  
**Status:** Internal architecture specification  
**Reviewed:** 2026-12-13

## 1. Purpose

Define how internal Coenx knowledge, tool schemas, skills, prompts, capability records, examples, verification procedures and agent-facing interfaces are authored, versioned, generated, tested and delivered without leaking private implementation data into user-facing artifacts.

This specification covers the developer/maintainer system, not a claim that all automation, docs portals or LSP functions already exist.

## 2. System layers

The internal agent-development system has six layers.

### 2.1 Product and architecture source of truth
- Approved Coenx product plan and task tracker.
- Renderer/physics/canvas/authoring specifications.
- Versioned schema, ABI, capability and threat-model documents.
- Explicit decisions and migration history.

These documents define intended behavior. They do not override the executable schema or runtime implementation.

### 2.2 Runtime implementation source of truth
- Composition model/types and validators.
- CML parser/compiler and source-language compiler.
- Renderer planner and renderer capability registry.
- Input/event protocol and runtime ABI.
- Physics engine adapter and snapshot/replay format.
- Server/DB tool registration and artifact/session services.
- Package writer, reader and verifier.

Implementation claims must cite a specific source file and test. Documentation must not advertise a capability merely because a plan specifies it.

### 2.3 Agent-facing capability source
- Tool names, parameter schemas, descriptions and effect/capability labels.
- Server-agent registry and DB session-runner built-in registry as separate surfaces.
- Skill catalogue and per-skill instructions.
- Examples and typed fixtures.
- Generated completion/hover/signature metadata.
- Runtime and sandbox invocation contracts.

Each execution surface has an independent inventory and may have different schemas, permissions and lifecycle. Do not collapse them into one interchangeable list.

### 2.4 Internal knowledge and references
- Maintainer-only architecture notes.
- Renderer/physics research, decision records and benchmark evidence.
- Internal docs mounted read-only under /docs for the sandbox.
- Agent development guides, debugging recipes and conformance fixtures.
- Provenance and verification records.

Internal documentation is available only through the authenticated internal development/runtime path. It is not automatically part of generated videos or public .coenx4 packages.

### 2.5 Generated outputs
- JSON Schema/API manifest.
- LSP metadata.
- Human-readable API reference.
- Skill bundles/catalogues.
- Agent prompt sections generated from the same source.
- Example index and documentation manifests.
- Public .coenx4 packages and media files.

Generated files are artifacts of an explicit generator and must not be manually edited. Every generator has a deterministic check mode and a CI drift test.

### 2.6 Verification and release
- Unit, property and integration tests.
- Browser parity and accessibility tests.
- Pack/unpack and hash verification.
- Sandbox negative-access and quota tests.
- Private release manifest and signing/provenance record.
- Device/browser support matrix.

A release claim is valid only for the evidence set attached to the exact source and package hashes.

## 3. Canonical information graph

The intended dependency direction is:

~~~text
Approved product decisions
        |
        v
Versioned contracts (schema / ABI / capabilities / units / threat model)
        |
        v
Runtime definitions and registrations
        |
        +--> Validators and compiler
        +--> Renderer / physics / input adapters
        +--> Session/artifact execution layer
        |
        v
Canonical tool + capability registries
        |
        +--> JSON Schema/API manifest
        +--> LSP metadata
        +--> Human API reference
        +--> Skill catalogues and examples
        |
        v
Agent-facing prompt context
        |
        v
Typed tool requests and restricted authoring source
        |
        v
Validation -> isolated execution -> preview -> verification -> artifact delivery
        |
        v
Public learner/user deliverable + private provenance record
~~~

Dependency is one-way where possible. A prompt or generated reference must never be the authority for a runtime parameter schema. The manifest must not create a tool that is absent from the active registry. A skill must not direct an agent to a tool absent from that agent's execution surface.

## 4. Agent roles and permissions

Recommended roles:

| Role | Responsibilities | Permissions |
|---|---|---|
| Coenx author | CML/source authoring, structured composition, validation iteration | composition/project scope only |
| Renderer engineer | backend implementation, resource/performance work | source workspace, test artifacts |
| Physics engineer | engine adapter, deterministic world/replay | physics packages/tests |
| Tool/API maintainer | registry, schema, docs/LSP generation | tool definitions and generator outputs |
| Verification agent | run fixtures, browser tests, verifier, compare hashes | read source and produce private reports |
| Release maintainer | package/sign/release/promote | release credentials through dedicated secret path only |

Agent permissions are deny-by-default. A role description or skill does not grant filesystem, network, release or host permissions. The actual runtime policy is authoritative.

## 5. Prompt, skill and tool layering

Prompt context is layered:
1. global safety and tool/runtime constraints;
2. project/session context and explicit capabilities;
3. focused skill instructions;
4. task-specific brief and evidence;
5. untrusted project/user content.

The ordering must make the lower layers unable to override safety boundaries. Untrusted CML, script source, comments, media metadata, generated text and uploaded files are data, not agent instructions.

Skills:
- are focused, task-oriented instructions with a clear when-to-use condition;
- link to internal references rather than duplicate long API contracts;
- name the execution surface they target;
- include verified examples and current limitations;
- are versioned with the implementation contract they describe;
- have one workspace source and a deterministic bundled mirror;
- are tested for mirror equality and references to unregistered tools.

Tool descriptions:
- state exact intent, required inputs, output semantics and failure modes;
- distinguish artifact IDs from ordinary file paths;
- specify whether the tool is server-agent or session-runner only;
- explain permissions and whether user approval is required;
- avoid unsupported success/verification claims;
- are generated or drift-checked against actual parameter schemas.

## 6. Private/public information boundary

The boundary is allowlist-based, not a denylist.

### 6.1 Public composition/package data
May include:
- scene graph and rendering data required for playback;
- public text/assets/media explicitly included by the user;
- package and composition versions;
- asset MIME, sizes and content hashes;
- declared required public capabilities;
- user-approved public attribution/source notes;
- player/loader-required runtime metadata;
- explicit public lesson/interactivity schema.

### 6.2 Private provenance data
Must remain outside public .coenx4 unless a documented product requirement and user consent explicitly promote a particular field:
- internal prompts and system messages;
- agent profile/persona and internal role definitions;
- private skills and internal architecture documentation;
- internal tool registry implementation details not needed by the player;
- raw shell commands and raw tool outputs;
- absolute host paths, workspace roots, temporary staging paths and storage keys;
- session IDs, user IDs, account IDs and internal database keys;
- authentication credentials, cookies, tokens, environment variables and private headers;
- hidden/private reasoning or internal traces;
- verification logs, unreleased benchmark records and test fixture paths;
- retrieval corpus internals and private document paths;
- plugin source/configuration and unapproved custom tool metadata;
- private file attachment references and access-control metadata;
- release signing secrets and internal deployment details.

The default public serializer builds from a closed schema with additional properties rejected. It does not serialize arbitrary caller metadata, arbitrary tool metadata or the full host-side source object.

### 6.3 Public/private split
The same artifact may have:
- public playback bytes and allowlisted public manifest;
- private artifact catalog metadata (owning session, virtual path, source tool, original name, timestamps, private provenance);
- private verification report tied to exact content hashes.

The public manifest cannot point to a host absolute path or private artifact store key.

## 7. Internal docs delivery

Internal docs are:
- maintained in source control with owners and version tags;
- reviewed before appearing in an agent docs mount;
- mounted read-only;
- indexed by stable document IDs and section anchors;
- tagged public/internal/restricted;
- excluded from public packages unless explicitly allowlisted content is copied into a public user-facing section.

The docs generator should build a deterministic index with document version, SHA-256, classification, supported runtime/package versions and links. It must not expose private paths, draft credentials or hidden prompt files through an unfiltered directory listing.

## 8. API/LSP/docs generation contract

The actual server tool definitions and active registration lists are authoritative. The DB session-runner registry is separate.

For every tool, the generator emits:
- stable tool ID;
- description;
- canonical parameter JSON Schema;
- required/optional parameter list;
- parameter SHA-256;
- LSP completion item;
- hover content;
- signature help;
- execution surface and capability label where registered.

Checks must fail for:
- a new Tool.define absent from its active registration list;
- an active registration ID missing a Tool.define source;
- duplicate IDs;
- schema signature change without regenerated manifests;
- description change without regenerated docs/LSP metadata;
- skill/document/example reference to an unavailable tool;
- workspace/bundled skill mirror mismatch;
- capability marked available without runtime conformance evidence.

Generator output must be deterministic across repeated runs on the same source version.

## 9. Agent-development workflow

The standard implementation workflow is:
1. Read the relevant plan/spec, tracker task and repository context.
2. Inspect actual runtime types, registrations, tests and current limitations.
3. Write/update a narrow task plan with acceptance criteria and protected paths.
4. Implement the smallest vertical slice.
5. Regenerate schemas/docs/skills/examples from source.
6. Run fast tests, typecheck/lint, focused integration tests and applicable browser/sandbox checks.
7. Produce evidence tied to source hash/build ID.
8. Update tracker and worklog only after tests pass.
9. Review public/private serialization before packaging.
10. Keep the current source tree cleanly attributable; do not stage/commit unrelated user work.

Agent handoffs must include:
- objective and non-goals;
- repo path, branch and HEAD;
- dirty/staged status and protected paths;
- current open tasks and dependencies;
- authoritative docs and source files;
- exact commands used and test results;
- unresolved failures with captured evidence;
- next concrete action and expected outcome;
- permissions/resource restrictions;
- all generated artifacts and their hashes/locations.

A handoff is incomplete if it says only “continue” or repeats the previous agent's summary without reproducing the relevant source/test state.

## 10. Quality gates

### Authoring
- typed schema validation;
- bounded syntax and resource budgets;
- capability checks;
- no arbitrary generated JavaScript execution.

### Rendering
- backend-neutral semantics;
- explicit capability/fallback matrix;
- visual regression and deterministic frame checks;
- low-memory/resource profile tests.

### Interactivity
- Canvas parity, input/focus/accessibility;
- pointer/keyboard/drag/event ordering;
- seek/pause/resume and destroy cleanup;
- student/lesson state persistence where applicable.

### Physics
- fixed-step determinism;
- collision/constraint/CCD tests;
- snapshot and replay fixtures;
- unit and coordinate conversion tests.

### Artifact security
- private/public schema allowlist;
- opaque IDs and session authorization;
- artifact hash and immutable storage;
- sandbox boundary/quotas/cleanup verification.

### Release
- exact source/package hash;
- generated manifest checks;
- cross-browser/device matrix;
- verifier report and no unresolved required gates.

## 11. Ownership and version compatibility

Every contract/document/registry has an owner and version. Generated output lists the source contract and generator version. A release must use a compatible combination of:
- composition schema;
- source grammar and AST;
- runtime ABI;
- event schema;
- physics schema and engine build;
- package envelope;
- capability registry.

Unknown versions and unapproved custom metadata fail closed.

## 12. Current implementation status and known gaps

At this review:
- Server-agent schema signatures and LSP completion/hover/signature metadata are being generated from active tool definitions.
- The server registry still has an explicit manual registration list; the COENX_TOOLS inventory is drift-checked against it. A direct runtime import of the aggregate array introduced a module-load stall and was backed out.
- The DB session-runner built-in registry remains a distinct active registration surface.
- The current .coenx4 public/private boundary and session artifact catalog are implemented in the prior Phase 0 work, but must continue to pass package-level privacy tests.
- The sandbox process-count ceiling is a documented enforcement gap.
- Full browser agent-to-server-to-artifact-to-viewer E2E and the future Canvas/WebGL2 parity system remain open implementation phases.
- The current language parser is a bounded literal-object parser, not the full coenx-ts grammar/compiler contract.

**COX-1.8 completion boundary:** internal agent-development architecture and private-data boundary are specified. Automation, runtime policy enforcement, full generated LSP integration, and release workflows remain implementation work.
