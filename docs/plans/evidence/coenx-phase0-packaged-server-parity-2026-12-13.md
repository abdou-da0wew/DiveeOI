# Coenx Phase 0 continuation evidence — 2026-12-13

**Worktree:** /home/ababado/DiveeOI-ai-learning-update  
**Branch:** task/voice-browser-e2e  
**HEAD:** 4e44bdc35eebf1fbcdeaefc1b78f9258eeca9e53  
**Scope:** COX-0.4.5, COX-0.5.12, server startup regression

## COX-0.4.5 — generated API reconciliation

Implemented:
- `packages/server/script/coenx-api-manifest.ts` parses the actual `Tool.define` declarations and checks them against `COENX_TOOLS`.
- Generated JSON Schema manifest with canonicalized schema SHA-256 values: `docs/coenx-api-schema-manifest.json`.
- Generated LSP completion, hover and signature metadata with the same schema hashes: `docs/coenx-api-lsp-manifest.json`.
- Generated readable server-agent tool reference: `docs/coenx-video-api-reference.generated.md`.
- Generated required-parameter request templates with their schema hashes: `docs/coenx-api-usage-examples.generated.md`.
- Inventory tests compare the server `Tool.define` list, `COENX_TOOLS`, the active manual `Tool.init` list, DB session-runner inventory, docs inventory and mirrored skill files.

Verification:
- From `packages/server`: `bun script/coenx-api-manifest.ts --check` — PASS, all four outputs up to date.
- `bun --config=/tmp/coenx-test-no-preload.toml test --timeout 30000 --reporter=dots test/tool/coenx-api-manifest.test.ts test/tool/coenx-video-inventory.test.ts test/setup/ctx7.test.ts` — 8 passed, 0 failed, 156 assertions.
- `bun run typecheck` — PASS (`tsgo --noEmit`).

Runtime registration decision:
- The server registry remains a manual `Tool.init` list.
- A direct refactor to consume `COENX_TOOLS` at runtime was attempted and then reverted because importing the aggregate at registry construction stalled module initialization in this worktree.
- The generator uses `COENX_TOOLS` as the canonical inventory; the static drift test proves it matches the live manual `Tool.init` list. No runtime registry merge is claimed.

## Startup regression

Root causes fixed:
- `src/setup/ctx7.ts` read workspace config while process-wide tool discovery runs before an `InstanceRef` exists. It now reads global config.
- `src/mcp/index.ts` eagerly read workspace config while constructing the process-wide MCP layer. The read now occurs inside lazy `InstanceState` initialization after an instance exists.
- `src/ssh/index.ts` read workspace config when starting a process-wide SSH listener. It now reads global config.

Regression test:
- `test/setup/ctx7.test.ts` asserts Context7 reads global config once and never reads instance config during global startup.

## COX-0.5.12 — development and packaged server

Build:
- From `packages/server`: `DIVEEOI_REUSE_WEB_UI=1 bun run script/build.ts --single --skip-install` — PASS.
- Packaged binary: `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi`.
- Observed artifact: ELF x86-64 executable, 190,671,024 bytes.

Authenticated startup smoke:
- Bun development server started with an isolated XDG home/config/data/cache directory, SSH disabled, and test-only Basic Auth credentials.
- `GET /global/health` returned HTTP 200 and `{"healthy":true,"version":"local"}`.
- The packaged `diveeoi` binary started with the same isolated environment and returned the same authenticated HTTP 200 health response.
- Both logs were checked for `InstanceState.context called without InstanceRef`; neither reported that startup failure.

Sandbox/artifact regression tests on the Bun package:
- `bun --config=/tmp/coenx-test-no-preload.toml test --timeout 30000 --reporter=dots test/tool/coenx-sandbox-runtime.test.ts test/tool/coenx-sandbox-output.test.ts test/tool/coenx-sandbox-prototype.test.ts test/server/artifact-api.test.ts`
- Result: 9 passed, 0 failed, 65 assertions.

Remaining COX-0.5.12 boundary:
- The packaged server build and authenticated startup are verified.
- The same sandbox/artifact invocation and artifact-ID round trip has not yet been driven through the compiled server process itself. Therefore COX-0.5.12 remains open. A health response is not a substitute for tool-level packaged E2E.

## Test harness caveat

The repository's normal Bun test preloader installs a global `afterAll` that imports and disposes `AppRuntime`. One combined run passed all Coenx assertions but then failed an unnamed hook with a timeout during this global teardown. Focused tests were rerun with a temporary `[test]` config at `/tmp/coenx-test-no-preload.toml` to omit that unrelated global teardown; those focused test processes exited 0. The temporary config is outside the repository and is not a project source change.

## Git preservation boundary

No files were staged, unstaged, restored, reset, stashed, committed or cleaned as part of this continuation. The repository already had a staged index with unrelated modifications and deletions, including earlier Coenx evidence/artifact paths. The zero-byte `.git/index.lock` was left untouched. See the current root `context.md` and the 2026-12-13 handoff for the exact current porcelain snapshot and protected paths.

## Post-commit packaged sandbox and artifact-ID end-to-end proof

**Recorded:** 2026-12-13 (Africa/Cairo)  
**Git HEAD at this proof:** `c730089` (`chore(deps): remove superseded patch files`)  
**Packaged binary:** `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi`  
**ELF build ID:** `b5188e4f53b53f3a346614bd78ba53f2ff234402`  
**Binary SHA-256:** `3b842ce6946c2e318437e94d352e58a183baba9755092401fad18794b5383104`

The packaged process was started with isolated XDG home/config/data/cache/state/runtime directories, loopback-only HTTP, SSH disabled, and test-only Basic Auth credentials. A local OpenAI-compatible mock model provider on loopback supplied a deterministic tool call. The mock refuses its first completion with HTTP 400 unless the packaged server includes `coenx_sandbox_exec` in the offered tool list; the request succeeded and the mock observed two completions (tool call, then final assistant response). No external model or paid API was used.

### Execution evidence

1. Authenticated `GET /global/health` returned HTTP 200: `{"healthy":true,"version":"1.19.7"}`.
2. `GET /config/providers?directory=...` exposed the configured test model `coenx-smoke/smoke-model` to the packaged process.
3. `POST /session` created local session `ses_d8eb14949fferz01VxjhNzwUF1`.
4. `POST /session/ses_d8eb14949fferz01VxjhNzwUF1/prompt_async` returned HTTP 204. The model issued a real `coenx_sandbox_exec` call.
5. The persisted session message contains a `coenx_sandbox_exec` tool part with `state.status = completed`, `exitCode = 0`, `timedOut = false`, and `outputTruncated = false`. Measured tool-call duration was 354 ms.
6. Command executed inside the sandbox:

   ```sh
   set -eu
   printf 'packaged-coenx-sandbox-proof\n' > /artifacts/packaged-server-proof.txt
   sha256sum /artifacts/packaged-server-proof.txt
   ```

7. The tool imported one artifact into the session catalog:
   - opaque ID: `art_1c1d039c-2f27-4dbd-84e7-ef8839a51997`
   - virtual path: `/artifacts/c63b69d1-9662-4a01-ad28-d9bed9507fe4/packaged-server-proof.txt`
   - size: 29 bytes
   - MIME: `text/plain`
   - SHA-256: `914a122e8a76b02ffe9b295f15240d0e255f7d41aa8927bee3e47aba8a94dcd1`
8. Authenticated `GET /session/{sessionID}/artifact/{artifactID}` returned HTTP 200. Base64-decoded bytes exactly matched `packaged-coenx-sandbox-proof\n`; recomputed SHA-256 matched both the API response and tool metadata.
9. A second session (`ses_d8ead66b4ffeuI1KxBxXPQCgiv`) listed zero artifacts. Reading the first session's artifact ID through the second session returned HTTP 400 `BadRequest`.

The runtime used Bubblewrap 0.11.1 and `prlimit` from util-linux 2.41.3. This exercises the packaged server's registered tool, real OS sandbox execution, output import, immutable artifact-ID read, and session ownership check through HTTP. It is not a shell-route or handler-only substitute.

**Result: COX-0.5.12 acceptance criteria PASS on the compiled packaged Linux server.** Phase 0 can close. The independent process-count ceiling remains unimplemented; the design target of 64 processes/run is still a security/release blocker and is not claimed as complete by this proof.

Reproduction workspace and logs were retained under `/tmp/coenx-packaged-sandbox-e2e-20261213/`. Temporary credentials and auth cookies are not included in this evidence.
