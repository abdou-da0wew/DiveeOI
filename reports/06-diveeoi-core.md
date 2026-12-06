# DiveeOI Core: Architecture, Cross-System Boundaries, and Risks

## 1. Scope

This examines core architecture and cross-cutting risks exposed by Codex, Voice, TL, and Coenx. It is not a complete audit of every API route, plugin, permission rule, filesystem boundary, or deployment target.

## 2. Architecture overview

DiveeOI is an OpenCode-derived, self-hosted AI development environment. The inspected stack combines Bun, TypeScript and Effect backend services, SolidJS/Vite UI, SQLite/Drizzle persistence, a custom LLM/provider layer, and a session-based tool agent. Other modules cover agents, sessions, permissions, plugins, MCP, LSP, tasks, SSH, memory, Targeted Learning, Voice Mode, and Coenx Video.

The central orchestrator is `packages/server/src/session/prompt.ts`. It coordinates prompt assembly, model streaming, tool calls, permissions, snapshots, context budgeting/compaction, watchdog behavior, repetition detection, memory, TL integration, and structured output.

## 3. Strong architectural choices

- Stable/volatile prompt separation supports provider prefix caching and reduces prompt churn.
- An ask-style permission default is safer than silently granting every tool operation, provided resource-level authorization is also enforced.
- Loop/watchdog controls help prevent sessions becoming trapped in unproductive tool cycles.
- Snapshots and compaction are necessary for long-running coding sessions and controlled context budgets.

## 4. Findings

### CORE-01: Session orchestration is highly coupled

**Severity: Medium. Confidence: Architectural assessment.** The central prompt/session path coordinates provider streaming, tool execution, permissions, context management, memory, TL, and feature hooks. This creates one coherent execution path but makes it difficult to reason about and test independently.

**Evidence:** Voice can appear in the UI while its gateway cannot start in packaged mode. TL tool authorization can diverge from session permission. Coenx prompts can advertise tools absent from the registry. These cross-package failures can escape package tests.

**Recommendation:** Keep the orchestrator as coordinator, but move feature-specific policy and lifecycle behind narrow interfaces with explicit contracts. Add tests at prompt assembly, tool registry, permission context, and feature-service boundaries.

### CORE-02: Native sidecar staging is fragmented

**Severity: Medium to High. Confidence: Build architecture gap.** Native components use subsystem-specific build/staging scripts and runtime assumptions. Coenx has its own native build path; retrieval and Voice have separate assumptions. Voice packaged startup demonstrates the practical risk.

**Impact:** Development can work while the compiled app fails because an executable, library, model, or runtime was not staged or resolved consistently.

**Recommendation:** Create a manifest-driven staging process. Each sidecar declares target triples, executable, libraries, model assets, environment, arguments, health checks, and shutdown behavior. The final build verifies all required artifacts.
### CORE-02: Native sidecar staging is fragmented

**Severity: Medium to High. Confidence: Build architecture gap.** Native components use subsystem-specific build/staging scripts and runtime assumptions. Coenx has its own native build path; retrieval and Voice have separate assumptions. Voice packaged startup demonstrates the practical risk.

**Impact:** Development can work while the compiled app fails because an executable, library, model, or runtime was not staged or resolved consistently.

**Recommendation:** Create a manifest-driven staging process. Each sidecar declares target triples, executable, libraries, model assets, environment, arguments, health checks, and shutdown behavior. The final build verifies all required artifacts.

### CORE-03: Package tests do not establish feature readiness

**Severity: High systemic risk. Confidence: Demonstrated by integration gaps.** Codex unit tests pass without OAuth concurrency coverage; Voice unit tests pass while packaged E2E cannot connect; TL tests/typecheck pass while resource authorization and model discovery remain unresolved; Coenx typecheck passes while output resolution and tool registration are inconsistent.

**Recommendation:** Require unit tests, package integration tests, cross-package contract tests, and packaged E2E. Release readiness must not be inferred from one layer.

### CORE-04: Tool descriptions can drift from registered schemas

**Severity: Medium. Confidence: Confirmed in Coenx; broader risk.** Coenx prompt descriptions reference tools absent from the registry. The model may call unavailable tools, wasting turns and producing avoidable errors.

**Recommendation:** Generate prompt capability descriptions from the runtime registry, or test every tool identifier in built-in prompts against actual registration.

### CORE-05: UI settings are not always authoritative

**Severity: Medium. Confidence: Confirmed in Voice.** Some Voice settings are hardcoded or omitted from the client protocol. UI state and effective worker configuration can diverge.

**Recommendation:** Use shared typed configuration schemas, validate on the server, and return effective runtime settings to the UI. Avoid hardcoded protocol values that shadow preferences.

### CORE-06: Packaged mode needs first-class verification

**Severity: High. Confidence: Demonstrated by Voice and Coenx.** Packaging changes executable paths, filesystem roots, resource extraction, and process spawning. Voice gateway startup and Coenx artifact output both have packaged-specific problems.

**Recommendation:** Treat packaged mode as a distinct runtime target. Test executable resolution, data directories, model lookup, writable output paths, child process lifecycle, and artifact retrieval using the actual packaged binary.

### CORE-07: Permission and resource authorization are separate controls

**Severity: High. Confidence: Demonstrated by TL.** A tool may be allowed for a session while a resource ID passed to it remains unauthorized. Allowlisting and permission prompts do not authorize every book, file, or project ID supplied by the model.

**Recommendation:** Every tool accepting a resource identifier must validate ownership and scope server-side. Centralize authorization helpers and test cross-session IDs.

## 5. Not verified

- A full server-wide TypeScript check was not rerun in the latest deep investigation due to laptop memory/resource constraints. This report is not evidence that the current server typecheck fails.
- Full application E2E was not rerun across all subsystems.
- Every API route, plugin, MCP server, memory path, filesystem operation, and SSH boundary was not audited.
- Deployment-specific exposure of internal ports was not established for every supported configuration.

## 6. Core recommendations

1. Make the runtime tool registry the source of truth for prompt capability declarations.
2. Add a native runtime manifest and packaging verification.
3. Add cross-session authorization tests for every resource-bearing tool.
4. Add a packaged smoke test that starts the app, opens a session, invokes a provider, and validates each required sidecar.
5. Keep the session orchestrator as coordinator while isolating feature policy behind testable contracts.
