# Coenx Phase 0 baseline inventory

Captured: 2026-12-12 05:15:48 EET
Repository: /home/ababado/DiveeOI-ai-learning-update
Branch: task/voice-browser-e2e
HEAD: 039b03c30b4a8620538b1a367e944c19d7f8df2a — Merge voice, learning, and Coenx hardening
Worktree entries: 188 modified/untracked paths.

## Preservation boundary

All pre-existing modified and untracked paths listed below are protected user/parallel-work state. Ownership cannot safely be attributed from Git status alone. Do not reset, clean, stash, checkout, overwrite, or mass-format them. Any planned change must be isolated to an explicitly reviewed path and preserve its pre-existing diff.

- Tracked modified paths: 142
- Untracked paths: 46
- Status buckets: {"M": 140, "D": 2, "??": 46}
- Top-level path groups: {"(root)": 9, "docs": 8, "packages": 162, "patches": 4, "plans": 4, "artifacts": 1}

### Full pre-existing status snapshot

~~~text
 M AGENTS.md
 M PROJECT_GUIDE.md
 M README.md
 M TODO.md
 M WORKLOG.md
 M bun.lock
 M docs/plans/INDEX.md
 M docs/plans/coenx-video-renderer-roadmap.md
 M docs/voice-mode/PLAN.md
 M findings.md
 M package.json
 M packages/app/package.json
 M packages/app/src/components/dialog-connect-provider.tsx
 M packages/app/src/components/prompt-input.tsx
 M packages/app/src/components/prompt-input/submit.ts
 M packages/app/src/components/prompt-input/voice.ts
 M packages/app/src/components/terminal.tsx
 M packages/app/src/components/titlebar.tsx
 M packages/app/src/context/directory-sync.ts
 M packages/app/src/context/server-sync.tsx
 M packages/app/src/context/terminal.tsx
 M packages/app/src/pages/layout.tsx
 M packages/coenx-video/native/coenx-video-native/src/render/effect.rs
 M packages/coenx-video/src/render/native-video.ts
 M packages/coenx-video/test/native-video.test.ts
 M packages/db/package.json
 M packages/db/src/account.ts
 M packages/db/src/adaptive/detect.ts
 M packages/db/src/adaptive/index.ts
 M packages/db/src/aisdk.ts
 M packages/db/src/control-plane/move-session.ts
 M packages/db/src/database/sqlite.bun.ts
 M packages/db/src/database/sqlite.node.ts
 M packages/db/src/fs-util.ts
 M packages/db/src/git.ts
 M packages/db/src/integration.ts
 M packages/db/src/io/governor.ts
 M packages/db/src/io/pressure.ts
 M packages/db/src/npm.ts
 M packages/db/src/observability.ts
 M packages/db/src/plugin/provider/cloudflare-ai-gateway.ts
 M packages/db/src/process.ts
 M packages/db/src/pty/ticket.ts
 M packages/db/src/ripgrep.ts
 M packages/db/src/system-context/index.ts
 M packages/db/src/tool-output-store.ts
 M packages/db/src/util/effect-flock.ts
 M packages/db/test/io/governor.test.ts
 M packages/db/test/io/pressure.test.ts
 M packages/db/test/location-layer.test.ts
 M packages/db/test/npm.test.ts
 M packages/db/test/pty/ticket.test.ts
 M packages/db/test/session-runner-tool-registry.test.ts
 M packages/effect-drizzle-sqlite/examples/basic.ts
 M packages/effect-sqlite-node/src/index.ts
 M packages/http-recorder/package.json
 M packages/learning/RETRIEVAL_V2_PLAN.md
 M packages/learning/native/retrieval/src/embed.rs
 M packages/learning/native/retrieval/src/main.rs
 M packages/learning/native/voice/Cargo.lock
 M packages/learning/native/voice/Cargo.toml
 M packages/learning/native/voice/scripts/fetch-models.sh
 M packages/learning/native/voice/src/main.rs
 M packages/learning/native/voice/src/tts_helper.rs
 M packages/learning/package.json
 M packages/learning/src/grounding/post.ts
 M packages/learning/src/grounding/verifier.ts
 M packages/learning/src/settings/defaults.ts
 M packages/learning/src/settings/schema.ts
 M packages/learning/test/memory-verify.test.ts
 M packages/llm/src/protocols/shared.ts
 M packages/llm/src/route/client.ts
 M packages/llm/src/schema/errors.ts
 M packages/llm/src/schema/events.ts
 M packages/sdk/package.json
 M packages/sdk/script/build.ts
 M packages/sdk/src/v2/client.ts
 M packages/sdk/src/v2/gen/client.gen.ts
 M packages/sdk/src/v2/gen/client/client.gen.ts
 M packages/sdk/src/v2/gen/client/index.ts
 M packages/sdk/src/v2/gen/client/types.gen.ts
 M packages/sdk/src/v2/gen/client/utils.gen.ts
 M packages/sdk/src/v2/gen/core/auth.gen.ts
 M packages/sdk/src/v2/gen/core/bodySerializer.gen.ts
 M packages/sdk/src/v2/gen/core/params.gen.ts
 M packages/sdk/src/v2/gen/core/pathSerializer.gen.ts
 M packages/sdk/src/v2/gen/core/queryKeySerializer.gen.ts
 M packages/sdk/src/v2/gen/core/serverSentEvents.gen.ts
 M packages/sdk/src/v2/gen/core/types.gen.ts
 M packages/sdk/src/v2/gen/core/utils.gen.ts
 M packages/sdk/src/v2/gen/sdk.gen.ts
 M packages/sdk/src/v2/gen/types.gen.ts
 M packages/server/package.json
 M packages/server/script/build.ts
 M packages/server/specs/effect/error-boundaries-plan.md
 M packages/server/src/account/schema.ts
 M packages/server/src/acp/service.ts
 M packages/server/src/agent/agent.ts
 M packages/server/src/auth/index.ts
 M packages/server/src/control-plane/workspace.ts
 M packages/server/src/effect/bridge.ts
 M packages/server/src/effect/instance-state.ts
 M packages/server/src/effect/run-service.ts
 M packages/server/src/lsp/client.ts
 M packages/server/src/main.ts
 M packages/server/src/provider/provider.ts
 M packages/server/src/server/routes/instance/httpapi/groups/experimental.ts
 M packages/server/src/server/routes/instance/httpapi/handlers/voice.ts
 M packages/server/src/session/llm.ts
 M packages/server/src/task/runner.ts
 M packages/server/src/tool/coenx-video.ts
 M packages/server/src/tool/learning/book-search.ts
 M packages/server/src/tool/machine/http-request.ts
 M packages/server/src/tool/registry.ts
 M packages/server/src/voice/bridge.test.ts
 M packages/server/src/voice/bridge.ts
 M packages/server/test/auth/auth-extended.test.ts
 M packages/server/test/fake/provider.ts
 M packages/server/test/server/httpapi-exercise/index.ts
 M packages/server/test/server/httpapi-sdk.test.ts
 M packages/server/test/server/httpapi-targeted-learning.test.ts
 M packages/server/test/server/repro2.test.ts
 M packages/server/test/server/repro3.test.ts
 M packages/server/test/session/estimate.test.ts
 M packages/server/test/session/memory-disabled-child.ts
 M packages/server/test/session/memory-integration.test.ts
 M packages/server/test/session/prompt.test.ts
 M packages/server/test/session/watchdog-restart.test.ts
 M packages/ui/package.json
 M packages/voice/README.md
 M packages/voice/package.json
 M packages/voice/scripts/sidecar-probe.ts
 M packages/voice/src/native.ts
 M packages/voice/src/server.ts
 M packages/voice/web/app.js
 D patches/@modelcontextprotocol%2Fsdk@1.29.0.patch
 D patches/effect@4.0.0-beta.74.patch
 M plans/MemoryPlan/MEMORY_IMPLEMENTATION_PLAN.md
 M plans/MemoryPlan/MEMORY_SERVER_INTEGRATION_PLAN.md
 M plans/Optimization_1.0/OPTIMIZATION_PLAN.md
 M plans/fix-InstanceRef_Startup_capture_plus_traceInteg/PLAN.md
 M records.md
?? artifacts/
?? docs/plans/coenx-canvas-first-interactive-simulation-TODO.md
?? docs/plans/coenx-canvas-first-interactive-simulation-plan.md
?? docs/research/COENX_VIDEO_SYSTEM_AUDIT_2026-12-10.md
?? docs/research/FEATURE_STATUS_2026-12-07.md
?? docs/voice-mode/COORDINATION.md
?? packages/app/s18-ui-probe.ts
?? packages/app/screenshots/
?? packages/app/src/components/prompt-input/voice-barge-in.test.ts
?? packages/app/src/components/prompt-input/voice-barge-in.ts
?? packages/app/src/components/prompt-input/voice-playback-turn.test.ts
?? packages/app/src/components/prompt-input/voice-playback-turn.ts
?? packages/db/src/adaptive/semaphore.ts
?? packages/db/test/adaptive/detect-storage.test.ts
?? packages/db/test/adaptive/semaphore.test.ts
?? packages/learning/native/voice/scripts/supply-manifest.template.json
?? packages/learning/native/voice/scripts/update-supply-manifest.py
?? packages/sdk/script/openapi-normalize.test.ts
?? packages/sdk/script/openapi-normalize.ts
?? packages/server/src/task/hook-policy.test.ts
?? packages/server/src/task/hook-policy.ts
?? packages/server/src/task/webhook.test.ts
?? packages/server/src/task/webhook.ts
?? packages/server/src/tool/coenx-video-lesson.test.ts
?? packages/server/src/tool/coenx-video-lesson.ts
?? packages/server/src/tool/learning/book-search-policy.test.ts
?? packages/server/src/tool/learning/book-search-policy.ts
?? packages/server/src/tool/machine/http-request-policy.test.ts
?? packages/server/src/tool/machine/http-request-policy.ts
?? packages/server/src/voice/gateway-config.test.ts
?? packages/server/src/voice/gateway-config.ts
?? packages/server/src/voice/gateway-manager.test.ts
?? packages/server/src/voice/gateway-manager.ts
?? packages/server/src/voice/gateway-runtime.test.ts
?? packages/server/src/voice/gateway-runtime.ts
?? packages/server/src/voice/session-events-types.ts
?? packages/server/src/voice/session-events.test.ts
?? packages/server/src/voice/session-events.ts
?? packages/voice/src/runtime-paths.test.ts
?? packages/voice/src/runtime-paths.ts
?? packages/voice/src/speech-text.test.ts
?? packages/voice/src/speech-text.ts
?? packages/voice/src/turns.test.ts
?? packages/voice/src/turns.ts
?? patches/@modelcontextprotocol%2Fsdk@1.32.0.patch
?? patches/effect@4.0.0-beta.103.patch
~~~

### Relevant Coenx/planning changes already present

~~~text
 M docs/plans/INDEX.md
 M docs/plans/coenx-video-renderer-roadmap.md
 M packages/coenx-video/native/coenx-video-native/src/render/effect.rs
 M packages/coenx-video/src/render/native-video.ts
 M packages/coenx-video/test/native-video.test.ts
 M packages/server/src/agent/agent.ts
 M packages/server/src/tool/coenx-video.ts
 M packages/server/src/tool/learning/book-search.ts
 M packages/server/src/tool/machine/http-request.ts
 M packages/server/src/tool/registry.ts
?? docs/plans/coenx-canvas-first-interactive-simulation-TODO.md
?? docs/plans/coenx-canvas-first-interactive-simulation-plan.md
?? packages/server/src/tool/coenx-video-lesson.test.ts
?? packages/server/src/tool/coenx-video-lesson.ts
?? packages/server/src/tool/learning/book-search-policy.test.ts
?? packages/server/src/tool/learning/book-search-policy.ts
?? packages/server/src/tool/machine/http-request-policy.test.ts
?? packages/server/src/tool/machine/http-request-policy.ts
~~~

## Plan and roadmap coexistence

- The canvas-first plan is a separate, untracked 1,727-line plan. It must not replace the established renderer roadmap.
- The companion execution TODO is also untracked. It records implementation authorization and Phase 0 as active.
- The existing renderer roadmap and index are already modified in this worktree. Preserve their current contents and inspect their diffs before changing either.
- docs/plans/coenx-canvas-first-interactive-simulation-plan.md — 137,150 bytes — SHA-256 ad5f063f6e77b987c997b0cbed1461d59bf3490a8477d833afe17fc45eef750d
- docs/plans/coenx-canvas-first-interactive-simulation-TODO.md — 17,132 bytes — SHA-256 49b7ba17b593e0d15006aa0c4009ab7e49b9761cd3469978d8a3c79a3ee0f703
- docs/plans/coenx-video-renderer-roadmap.md — 51,045 bytes — SHA-256 20c4a50dc9a9a02394148a1bbc67afaf6f5045a16891638fcbbdb0cfc57bf841
- docs/plans/INDEX.md — 6,450 bytes — SHA-256 259d37d5db6f4100980b190a982a16b2895ea40e39b13710a793b14b3c34bc8b

## Current relevant diff summary

### plan_and_index

~~~text
docs/plans/INDEX.md                        | 2 ++
 docs/plans/coenx-video-renderer-roadmap.md | 8 ++++++++
 2 files changed, 10 insertions(+)
~~~

### coenx_runtime

~~~text
.../native/coenx-video-native/src/render/effect.rs | 53 ++++++----------------
 packages/coenx-video/src/render/native-video.ts    | 34 ++++++++++++--
 packages/coenx-video/test/native-video.test.ts     |  2 +-
 3 files changed, 45 insertions(+), 44 deletions(-)
~~~

### server_agent_tools

~~~text
packages/server/src/agent/agent.ts      |   2 +-
 packages/server/src/tool/coenx-video.ts | 132 ++++++++++++++++++++++++--------
 packages/server/src/tool/registry.ts    |   5 +-
 3 files changed, 103 insertions(+), 36 deletions(-)
~~~

## Package script inventory

~~~json
{
  "root": {
    "name": "diveeoi",
    "scripts": {
      "dev": "bun --cwd packages/server dev",
      "dev:watch": "bun --cwd packages/server dev:watch",
      "dev:web": "bun --cwd packages/app dev",
      "dev:both": "concurrently --names server,app --prefix-colors cyan,green \"bun --cwd packages/server dev:watch\" \"bun --cwd packages/app dev\"",
      "smoke": "bun tests/framework/runner.ts smoke",
      "test:framework": "bun tests/framework/runner.ts all",
      "build": "bun scripts/build.ts",
      "build:nobin": "bun scripts/build.ts --no-binary",
      "build:current": "bun scripts/build.ts --current",
      "build:all": "bun scripts/build.ts --all",
      "typecheck": "bun turbo typecheck",
      "lint": "oxlint",
      "lint:biome:remote": "biome lint packages/server/src/ssh-client/connection.ts packages/server/src/ssh-client/index.ts packages/server/src/ssh-client/remote-fs.ts packages/server/src/ssh-client/remote-search.ts packages/server/src/ssh-client/sftp-discovery.ts packages/server/src/ssh-client/sftp-fs.ts packages/server/src/ssh-client/sftp-fs.test.ts packages/server/src/ssh-client/sftp-paths.ts packages/server/src/ssh-client/ssh-host-verifier.ts packages/server/src/ssh-client/ssh-host-verifier.test.ts packages/server/src/ssh-client/types.ts packages/server/script/remote-ssh-smoke.ts packages/app/src/components/remote-session-api.ts packages/app/src/components/dialog-session-remote.tsx packages/app/src/components/settings-v2/remote-sessions.tsx packages/app/src/components/settings-v2/remote-sessions-model.ts packages/app/src/components/settings-v2/remote-sessions-content.tsx packages/app/src/components/settings-v2/remote-sessions-form.tsx packages/app/e2e/smoke/remote-sessions.spec.ts packages/app/e2e/smoke/remote-session-attach.spec.ts packages/app/playwright.config.ts packages/app/e2e/utils/mock-server.ts",
      "clean": "rm -rf packages/*/dist packages/*/.turbo"
    }
  },
  "coenx_video": {
    "name": "@diveeoi/coenx-video",
    "scripts": {
      "typecheck": "tsgo --noEmit",
      "test": "bun test",
      "build:native": "cargo build --manifest-path native/coenx-video-native/Cargo.toml --release",
      "fmt:native": "cargo fmt --manifest-path native/coenx-video-native/Cargo.toml --all -- --check",
      "lint": "oxlint src test scripts",
      "vendor:imagemagick": "bun scripts/vendor-imagemagick.ts",
      "setup:python": "bash scripts/setup-renderer-python.sh"
    }
  },
  "server": {
    "name": "@diveeoi/server",
    "scripts": {
      "typecheck": "tsgo --noEmit",
      "test": "bun test --timeout 30000 --only-failures",
      "test:isolated": "bun test --timeout 30000 --only-failures --isolate",
      "test:remote": "bun --config ./bunfig.remote-test.toml test src/ssh-client/sftp-fs.test.ts src/ssh-client/ssh-host-verifier.test.ts",
      "test:httpapi": "bun run script/httpapi-exercise.ts --mode coverage --fail-on-missing --fail-on-skip && bun run script/httpapi-exercise.ts --mode auth --fail-on-missing --fail-on-skip && bun run script/httpapi-exercise.ts --mode effect --fail-on-missing --fail-on-skip",
      "bench:test": "bun run script/bench-test-suite.ts",
      "profile:test": "bun run script/profile-test-files.ts",
      "build": "bun run script/build.ts",
      "dev": "bun run --conditions=browser ./src/main.ts",
      "dev:watch": "bun --watch run --conditions=browser ./src/main.ts"
    }
  }
}
~~~

## Baseline execution status

- No package tests, typechecks, native Rust tests, browser E2E tests, or build commands were run as part of this inventory.
- Historical test counts in prior reports are not current baseline evidence. The TODO asks for a fresh baseline against this exact worktree.
- Native sidecar compilation state has not yet been proven by this inventory.
- Do not launch broad/heavy test suites until package-specific commands, known memory limits, and the resource policy have been checked.

## Safe first change boundary

1. Finish read-only inventory and inspect existing diffs in the Coenx renderer, server tool/registry, agent, roadmap, and index.
2. Capture current verifier behavior and add a regression test before changing implementation.
3. Keep unrelated app, database, SDK, voice, learning, and LLM changes untouched.
4. Prefer new isolated evidence/docs files for Phase 0. Do not modify shared source files until their existing diff is understood.
5. All sandbox work must fail closed; arbitrary shell execution is not allowed to fall back to unrestricted host execution.

## Phase 0 task mapping

- COX-0.1.1: branch, HEAD, porcelain status, and relevant diffs captured here.
- COX-0.1.2: all existing modified/untracked paths are protected; individual ownership is unknown and must not be inferred.
- COX-0.1.3: plan/roadmap files identified as separate artifacts; detailed overlap/conflict reconciliation remains open.
- COX-0.1.4: root, Coenx package, and server scripts inventoried; native build and fresh test baseline remain open.
- COX-0.1.5: safe change boundary recorded above; refine only after reviewing relevant diffs.

## Immediate next inspection

Inspect the existing diff in packages/server/src/tool/coenx-video.ts and packages/server/src/tool/registry.ts, followed by the native renderer diff and verifier implementation. Determine whether the current dirty changes already contain part of Phase 0 work before any source edit.


## Phase 0 execution addendum — verifier correction

### False-positive reproduced and gated

The server tool's original .coenx4 branch called validateCoenx() but unconditionally returned {ok:true, validated} whenever the function returned a non-null value. The validator's documented result is structured and can return {ok:false, issues}; a malformed archive therefore flowed into a success verdict.

Changes made:
- Added packages/server/src/tool/coenx-video-verification.ts, a fail-closed normalizer. Only an explicit ok:true passes; absent, malformed, or false results fail.
- Updated packages/server/src/tool/coenx-video.ts to use the normalizer at the validateCoenx() boundary. Existing worktree changes in this large file were preserved; the patch only added the helper import and replaced the unconditional success wrapper.
- Added packages/server/test/tool/coenx-video-verify.test.ts, covering an actual invalid ZIP-based .coenx4 validator result, malformed/missing results, and the explicit-success case.

### Evidence

- Regression cases: 3 passed, 0 failed, 8 assertions. The repository test body was run from an isolated /tmp copy with only import paths rewritten to absolute paths. The same cases were not run through the standard server test bootstrap because packages/server/bunfig.toml preloads OpenTUI and test/preload.ts; even a one-line smoke test stalls before the test body. The config was left untouched.
- Oxlint on the new helper and repository test: 0 warnings, 0 errors.
- Standalone TypeScript 5.8.2 check of the helper: passed.
- The full three-file Oxlint invocation returned 0 errors but reported 10 warnings in the pre-existing coenx-video.ts; none were in the new helper or test file.
- No full server typecheck, full Coenx tests, native Rust tests/build, browser E2E, or app file-endpoint validation was run.
- tsgo is referenced by the server package script but was not present in node_modules/.bin; the configured package typecheck could not be invoked.

### Remaining verifier work

The false-positive result-shape bug is gated, but the broader verifier contract is not complete. It still needs source/artifact SHA-256 binding and negative fixtures for missing runtime features, corrupted assets, and hash mismatches. Draft/preview-to-VERIFIED state transitions also need proof.

### Containment follow-up

resolveRealOutputRoot() currently resolves the instance and worktree roots, then constructs the renders child path. It does not visibly canonicalize that child before using it. A symlinked renders directory or symlinked destination file may be a containment escape; this is an inspection finding, not yet a reproduced exploit. Add a targeted regression before changing this code.


### Verification update — 2026-12-12 05:34 EET

- Refactored the production boundary into validateCoenxContainerForVerification(), which lazily imports the Coenx container module, calls the real validateCoenx(), and fails closed on structured invalid/missing/malformed results. CoenxVideoVerifyTool calls this exact helper.
- The repository test file now passes using an explicit minimal Bun config and absolute test path, bypassing the package preload without editing bunfig.toml: 3 passed, 0 failed, 6 assertions.
- Oxlint on the new helper and test: 0 warnings, 0 errors. Standalone TypeScript 5.8.2 strict helper check: passed.
- Full CoenxVideoVerifyTool initialization through Agent.defaultLayer was attempted but exceeded a 30-second bound before completing. That integration test was removed; no full tool-wrapper test pass is claimed.
- The standard server preload stalls even on a one-line smoke test; configuration was not changed.


## Full Coenx baseline and output-path hardening — 2026-12-12 05:42 EET

### Coenx package baseline

- Full suite: 169 passed, 0 failed, 571 assertions across 23 files. Command used one worker and max-concurrency 1 to limit load.
- The subset previously run (authoring, format, fonts, container, effects) passed 54 tests; this is included in, not additional to, the full 169.
- Coenx package Oxlint: 0 errors, 1 warning in the pre-existing scripts/bench-live-physics.ts (unused MOLECULES constant).
- cargo fmt --manifest-path native/coenx-video-native/Cargo.toml --all -- --check passed.
- Rust native unit tests were not run. Existing native binary was present, but no rebuild or Rust compile was done.
- The TS native-preview package is installed but the platform package does not contain the tsgo executable. Full package TypeScript checking remains unverified. The new server helper files pass strict TypeScript 5.8.2 targeted checks.
- Package test files for container/browser/native-facing behavior ran as part of the 23-file suite. A direct DiveeOI app-side viewer smoke test was not run.

### Canonical output-directory containment

- Extracted the Coenx output resolver into packages/server/src/tool/coenx-video-paths.ts and updated pack/audio code paths to use its canonical output directory.
- The resolver validates that the instance is inside the real worktree, prepares/resolves the renders directory, and requires the resolved target to remain inside the canonical active project directory (not merely somewhere in the broader worktree).
- It rejects symlinks escaping the active project, including symlinks to sibling projects inside the worktree. Internal symlinks are canonicalized and writers use the canonical target path.
- Permission preflight with prepare=false does not create a renders directory. The audio writer re-resolves with prepare=true after permission; the pack/render path also re-resolves before writing.
- Resolver errors avoid exposing absolute filesystem paths. The verifier helper also sanitizes the supplied absolute artifact path and returns a generic failure if the validator throws.
- Regression evidence: 5 path tests pass, including the two escape cases, canonical in-project symlink behavior, permission preflight, and standard path. The external/sibling symlink cases were observed failing before the final containment correction.
- Final combined server regressions: 9 passed, 0 failed, 16 assertions. New files: Oxlint 0 warnings/errors, Prettier check passed, strict TypeScript 5.8.2 helper check passed.
- No BunFS path was returned to the model in this implementation path. Full app artifact endpoint/session catalog integration is still open.


## Preservation inventory and native baseline reconciliation — 2026-12-12 12:06 EET

See docs/plans/evidence/coenx-phase0-preservation-reconciliation-2026-12-12.md for the full protected-path manifest, ownership policy, package scripts and roadmap comparison.

- Frozen pre-existing dirty paths: 198 (140 modified, 2 deleted, 56 untracked). Three subsequently created evidence files bring the current dirty count to 201; they are task-owned outputs.
- All 198 pre-existing paths are protected. Ownership is unconfirmed where Git cannot prove it. The earlier 188-path count has no retained path list, so the ten-path delta cannot be attributed.
- Native Cargo tests: 16 passed; Rust fmt check passed. Offline no-run build succeeded.
- Fallback TypeScript 5.8.2 package check reports src/render/native.ts:118:51 (assetPath not in ImageNode). The official tsgo executable is absent. The diagnostic source is not modified in Git.
- Existing renderer roadmap remains active and complementary; no direct conflict found. Do not replace it.
- Overall Phase 0 remains open for direct app viewer/browser proof and sandboxed artifact delivery, among other verifier gates.
