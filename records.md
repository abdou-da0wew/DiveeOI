# Repository Audit Records

This file records what was run, what commit it tested, and what the result can and cannot prove. It is appended during the audit.

## 2026-12-05 — source and checkout boundary

- Local committed HEAD: 08648392d4d9e61645aa78645426697003bfbd1a.
- GitHub dev clone tested: 31f217bc9661b962041228b35e42d0a2aaf934c6.
- The source trees compared equal (git diff --name-only HEAD dev returned no paths). The local worktree already contained dirty docs, reports, screenshots, and probe artifacts; these were preserved. No code was edited locally and no local changes were pushed.
- Tests/builds ran in clean /content/DiveeOI on a Colab CPU VM: Ubuntu 24.04.5, 2 CPU cores, 12 GB RAM. Toolchain: Bun 1.4.5, Rust 1.100.1, Go 1.27.4, FFmpeg 6.1.1. bun install --frozen-lockfile succeeded (1,179 packages); third_party/motion-graphics submodule was checked out.
- The root package manifest pins Bun 1.4.5; a workspace instruction snapshot says 1.3.14. The tested version matches package.json.

## Typecheck

- Command: bun turbo typecheck --concurrency=1 --continue=always.
- Result: 14 tasks passed, 1 failed: @diveeoi/server#typecheck. There were 41 diagnostics across 10 server files: 10 production-source diagnostics and 31 test diagnostics.
- Production diagnostics: control-plane/workspace.ts (5), provider/provider.ts (4), tool/coenx-video.ts (1; “balanced” not assignable to the accepted preset literals).
- Test diagnostics: test/fake/provider.ts (1), test/server/httpapi-exercise/index.ts (14), test/server/httpapi-targeted-learning.test.ts (2), test/session/estimate.test.ts (3), test/session/memory-disabled-child.ts (1), test/session/memory-integration.test.ts (8), test/session/watchdog-restart.test.ts (2).
- Interpretation: reproducible on the tested commit/toolchain. Other package typechecks passed; this does not prove runtime correctness.

## Bun dependency audit

- Commands: `bun audit --json` and `bun audit --production --json`, after `bun install --frozen-lockfile`, in `/content/DiveeOI` on tested commit `31f217bc9661b962041228b35e42d0a2aaf934c6`.
- Both commands exited 1 because advisory records were found; they did not modify the lockfile or manifests. Bun returned JSON as a package-name-to-advisory-array map (not an npm-style `vulnerabilities` object); the first parser missed that shape, then the corrected parser counted it.
- Raw Bun JSON was stored temporarily on the Colab VM at `/content/bun-audit-all.json` and `/content/bun-audit-production.json`; the complete advisory ID inventory below is durable in this local record.
- All dependencies: 252 advisory records across 44 package names: 6 critical, 108 high, 112 moderate, 26 low.
- Production graph (`--production`): 224 records across 36 package names: 5 critical, 96 high, 101 moderate, 22 low. Dev-only remainder: 28 records across 8 package names: 1 critical, 12 high, 11 moderate, 4 low.
- Critical production entries: `cross-spawn@7.0.6` (1250823), `proxy-addr@2.0.7` (1241210), `seroval@1.3.2` (1124299, 1250969), and `tar@7.5.17` (1123940). Dev-only critical: `shell-quote@1.8.4` (1241332).
- The list below gives resolved versions found under the installed frozen tree, production/dev classification, and every npm advisory record ID reported by Bun. Severity suffixes are C/H/M/L. Dependency reachability, vulnerable call-path use, and safe remediation versions still need individual review.

| Package and resolved version(s) | Graph | Advisory IDs and severity |
|---|---|---|
| `@ai-sdk/provider-utils` 4.0.21, 4.0.23, 4.0.27, 4.0.33 | production | 1193659 L |
| `@babel/core` 7.28.0, 7.28.4 | production | 1123528 L |
| `@fastify/busboy` 2.1.1 | production | 1240982 H; 1241276 M |
| `@hey-api/openapi-ts` 0.90.10 | dev-only | 1139367 M |
| `@hono/node-server` 1.19.14 | production | 1139322 M; 1243661 M; 1246357 M |
| `@modelcontextprotocol/sdk` 1.29.0 | production | 1242628 H; 1242649 H; 1242667 M; 1243488 H; 1244498 M; 1250728 H |
| `@opentelemetry/core` 2.6.1 | production | 1153174 M |
| `baseline-browser-mapping` 2.10.40 | production | 1193686 M |
| `body-parser` 2.3.0 | production | 1243074 H |
| `brace-expansion` 2.1.1, 5.0.6 | production | 1130589 H; 1130591 H; 1130734 H; 1130736 H; 1123896 H; 1123898 H; 1240107 H; 1240109 H; 1240111 H; 1240101 M; 1240103 M; 1240105 H |
| `browserslist` 4.28.4 | production | 1153171 H; 1153172 H |
| `cross-spawn` 7.0.6 | production | 1250823 C; 1251546 H; 1251581 H |
| `diff` 8.0.2, 8.0.3, 9.0.0 | production | 1112706 L |
| `dompurify` 3.3.1 | production | 1120802 M; 1120803 M; 1120813 M; 1115668 M; 1117138 M; 1117139 M; 1117140 M; 1124233 M; 1124234 L; 1124235 L; 1124236 L; 1124237 M; 1124238 M; 1124239 M; 1124240 M; 1124241 M; 1240978 L; 1138538 M; 1241204 L; 1242882 L; 1247850 L; 1251466 M; 1251537 H |
| `effect` 4.0.0-beta.74 | production | 1245930 M |
| `fast-uri` 3.1.2 | production | 1158524 H; 1158527 H; 1158530 H; 1130720 H; 1124064 H; 1204921 H; 1239943 H; 1240091 M; 1243098 M; 1243101 L; 1243107 L |
| `fastify` 5.8.5 | production | 1158514 M; 1158519 M; 1240639 M; 1240641 H; 1240642 H; 1240643 H; 1240644 H |
| `find-my-way` 9.6.0 | production | 1124273 H |
| `glob` 10.5.0, 11.1.0, 13.0.5, 9.3.5 | production | 1250742 M; 1250818 M; 1251594 M |
| `happy-dom` 20.10.6 | dev-only | 1243658 M; 1243084 H; 1243623 H |
| `hono` 4.12.27 | production | 1130733 M; 1138771 M; 1138772 L; 1138773 M; 1193729 M; 1193730 M; 1193731 M; 1240640 M; 1242595 M; 1246368 M; 1246369 M; 1246373 M; 1246374 M; 1250776 L |
| `ip-address` 10.2.0 | production | 1130722 H; 1130723 M; 1130724 M; 1239948 M; 1239949 M; 1240097 M; 1240098 M; 1242883 M |
| `js-yaml` 3.15.0, 4.3.0 | production | 1138114 H; 1138115 H; 1193726 H; 1193727 H |
| `katex` 0.16.27 | production | 1241206 L |
| `minimatch` 10.0.3, 10.2.5, 8.0.7, 9.0.9 | production | 1113466 H; 1113545 H; 1113553 H; 1244623 M; 1251034 M |
| `nanoid` 3.3.15 | dev-only | 1138811 H; 1139427 H |
| `nodemailer` 6.10.1 | production | 1158513 H; 1109804 M; 1120795 M; 1120796 M; 1115470 L; 1116270 M; 1123478 H; 1193741 M; 1193770 M; 1193778 H; 1193779 M; 1243442 M; 1243443 M; 1243444 M; 1243092 M; 1243093 M; 1241195 H; 1240114 H; 1239931 M; 1240033 M; 1242826 M; 1243091 M |
| `postcss` 8.5.15 | dev-only | 1130709 M; 1139510 H |
| `postcss-selector-parser` 7.1.4 | production | 1243380 M |
| `protobufjs` 7.6.4 | production | 1123964 M |
| `proxy-addr` 2.0.7 | production | 1241210 C |
| `qs` 6.15.3 | production | 1158506 M; 1158507 M; 1243687 M |
| `seroval` 1.3.2 | production | 1112482 H; 1112487 H; 1112488 H; 1112494 H; 1119405 H; 1124299 C; 1241208 H; 1243612 H; 1243614 H; 1250969 C |
| `sharp` 0.34.5 | production | 1124066 H; 1193725 H; 1241331 H |
| `shell-quote` 1.8.4 | dev-only | 1123944 H; 1241332 C |
| `socket.io-parser` 4.2.6 | production | 1130713 H |
| `source-map-js` 1.2.1 | dev-only | 1241209 H |
| `tar` 7.5.17 | production | 1123939 M; 1123940 C; 1123941 H; 1145647 H; 1251110 H; 1251111 H; 1251112 H; 1251113 M; 1251114 H; 1251100 H; 1251101 H; 1251102 H; 1251103 H; 1251105 H; 1251106 H; 1251115 H; 1251116 H; 1251118 H; 1251319 H; 1251320 H; 1251643 H |
| `toml` 4.1.1 | production | 1164824 H; 1164825 H; 1246095 H; 1242862 H; 1242863 H; 1242864 H |
| `turbo` 2.8.13 | dev-only | 1119389 L; 1121861 M |
| `undici` 5.29.0, 6.27.0, 8.5.0 | production | 1112496 M; 1114594 M; 1114638 H; 1114640 H; 1114642 M; 1130714 M; 1130716 M; 1130717 H; 1130725 M; 1130727 M; 1130728 M; 1130730 M; 1130732 M; 1121242 M; 1121255 L; 1137243 L; 1239932 M; 1239934 M; 1240035 M; 1240037 L; 1240039 L; 1240040 H; 1240042 H; 1240043 M; 1240045 M; 1240047 L; 1240049 H; 1240051 L; 1240054 M; 1243077 M; 1243079 M; 1243080 M; 1243112 H; 1243114 H; 1243472 H; 1243474 H; 1243476 H; 1243477 H; 1243479 H; 1243480 M; 1243482 M; 1243483 M; 1244534 H |
| `vite` 7.1.4 | dev-only | 1107326 L; 1107330 L; 1109137 M; 1120785 M; 1116230 M; 1116232 H; 1116235 H; 1242725 L; 1242731 M; 1242659 H; 1242623 M; 1242652 M; 1243433 M |
| `ws` 8.21.0 | production | 1251030 H |
| `zod` 3.25.76, 4.1.8 | production | 1243066 H |

The scan's current package graph and advisory database are time-sensitive; counts can change as advisories and lockfiles change. No automatic fix command was run.

## Package tests

Serial package test sweep; SKIP_LIVE_EMBED=1. App, Coenx, DB, Effect SQLite adapter, HTTP recorder, Learning, LLM, Memory, Profiler, UI, and Voice packages were run. Server ran for 20 minutes and was interrupted before a final summary. An integrated framework run later retried the suite after build and recorded the final suite-level status below.

| Package | Result |
|---|---|
| app | 462 passed total: 460 unit + 2 virtualizer; 0 failed |
| coenx-video, initial run before native build | 146 passed, 12 skipped, 6 failed; one native case lacked the native binary, five render cases rejected temp output paths outside projectRoot |
| db | 1,130 passed, 3 failed, 3,042 assertions; failures: LocationServiceMap isolation assertion; public native OpenCode API test timed out after 5 seconds; lane test expected hdd→hdd but host-aware detection reported ssd→hdd |
| effect-drizzle-sqlite | 7 passed |
| http-recorder | 33 passed |
| learning | 330 passed, 2 skipped live tests, 0 failed |
| llm | 275 passed, 30 skipped, 0 failed |
| memory | 14 passed |
| profiler | 30 passed |
| server | Initial run interrupted at 20 minutes; 32 failures observed in partial output, no final suite result. Integrated run later timed out at 20 minutes as well, so server suite remains incomplete. Partial logs include missing temp config .gitignore, workspace-ID expectation, unavailable test DB, and registry attempts to install the internal plugin; causes are not all classified. |
| ui | 83 passed |
| voice | 18 passed |

Package test log on the Colab disk: /content/package-tests.log. The server package must not be marked green; the run is incomplete.

## Builds and native renderer

- Command: bun run build:current, on the clean Colab clone. Result: exit 0; 5/5 Turbo tasks successful. Vite transformed 2,407 modules. The root server build generated the embedded web UI and built the current Linux x64 binary; the build script's --version smoke check passed.
- Build emitted large-chunk warnings for several bundled UI assets. This is a size/performance warning, not a build failure.
- Command: bun run build:native in packages/coenx-video. Result: Rust/Cairo release native renderer built successfully.
- Coenx suite rerun after native build initially selected NVENC on the CPU-only VM and failed with “Cannot load libcuda.so.1”; `DIVEEOI_GPU=off` was then applied to the integrated framework run. Its five remaining Coenx failures were all the relative-output/project-root fixture mismatch in F-18.
- The integrated rerun was after the root build, so the generated embedded web UI file was present; the server unit suite still exceeded its 20-minute budget.

## Source candidate scans

- Read-only pattern sweeps covered browser HTML sinks, process execution, filesystem access/path resolution, and TODO/stub/placeholder markers across the main runtime packages.
- The Markdown component sanitizes parsed HTML with DOMPurify before insertion. The @pierre/diffs prerendered markup path was traced to its package API, but no tainted-content-to-script execution path was established; no XSS finding is claimed from this scan.
- Confirmed that the source still imports/registers the experimental TUI API and handlers and that the plugin package still exports ./tui. This conflicts with the supplied guide's blanket TUI-removal statement but does not show that a full TUI client remains.
- Markdown links and line anchors in findings.md/worklog.md/records.md were programmatically checked against the local source tree; none were missing or out of range.

## Integrated framework run

- Command: `bun run test:framework`, from the clean Colab clone, with `FW_TIMEOUT_MS=1200000`, `DIVEEOI_GPU=off`, and `SKIP_LIVE_EMBED=1`.
- Framework report: 18 pass, 2 fail, 1 skip, 1 timeout; overall verdict RED after 22m25s. Smoke: 5/5 pass. Unit: 10 pass, Coenx and DB fail, server times out. Integration: 3/3 pass. E2E: skipped because Playwright browsers were not installed.
- Coenx: 156 pass, 3 browser tests skipped, 5 fail. Each failure is the already-confirmed relative output path resolving outside the test's temp `projectRoot`, not a product renderer failure.
- DB: 1,130 pass, 3 fail. The LocationServiceMap isolation assertion remains a current-tree failure (the framework report labels it pre-existing based on a different sprint-baseline commit; this audit did not independently run that historical baseline). The public native OpenCode API test hit its five-second test timeout. The media-lane test expected an HDD source but the Colab filesystem was detected as SSD, so its expectation is host-sensitive.
- Server unit suite timed out at 20 minutes; do not report it as passed. The framework report called it pre-existing relative to sprint-baseline `c0951df`, but this audit's tested source was `31f217b`; that baseline comparison was not independently reproduced here.
- Remote report and logs: `/content/DiveeOI/tests/framework/last-report.md`, `/content/DiveeOI/tests/framework/logs/unit-07-coenx-video.log`, `/content/DiveeOI/tests/framework/logs/unit-08-db.log`, and `/content/framework-all.log`.

## In progress / pending

- Bun dependency audit is complete and recorded above. Cargo, Go, Python training requirements, and source-security scans remain pending.
- Packaged binary: the build-time --version smoke passed. Isolated loopback server startup and HTTP auth/UI probes are pending.
- Live network: no external production endpoint has been probed yet; any further probe will be read-only and limited to an endpoint named in the project configuration or docs. The packaged-server loopback probe is pending.
- Rust retrieval and voice sidecar tests, Go module tests, server test rerun, and final worktree/VM shutdown checks are pending.
- Go verification process `e731b8d9-4c1` completed sequentially across three modules. `packages/mcp/built-in/diveeoi-mcp` and `packages/mcp/built-in/opencode-db-reader` have no test files; both `go test ./...` (compile) and `go vet ./...` exited 0. `tools/self-hosted-ci` passed seven internal package test suites and `go vet ./...` exited 0. Exact outputs are `/content/DiveeOI/tests/go/packages-mcp-built-in-diveeoi-mcp-{test,vet}.log`, `/content/DiveeOI/tests/go/packages-mcp-built-in-opencode-db-reader-{test,vet}.log`, and `/content/DiveeOI/tests/go/tools-self-hosted-ci-{test,vet}.log`.

## Go tests and vulnerability scan

- `go test ./...` and `go vet ./...` ran in all three Go modules on the Colab clone. The two built-in MCP modules have no test files and both compiled/vetted cleanly. `tools/self-hosted-ci` passed all seven test-bearing internal packages; vet passed.
- Installed `govulncheck` v1.10.0 and ran source-aware `govulncheck -show verbose ./...` in each module. `opencode-db-reader` and `tools/self-hosted-ci` had no vulnerability results. `diveeoi-mcp` reported zero vulnerabilities in reachable code and zero in vulnerable packages it imports, but three vulnerabilities in required modules not apparently called by the scanned code:
  - `GO-2026-6911`, `github.com/mark3labs/mcp-go@v0.55.1`, fixed in `v1.5.1-0.20261109144041-2f5b9637ea84`: unsafe redirect/SSE endpoint handling in client HTTP/SSE/OAuth transport. Scanned code did not reach those symbols.
  - `GO-2026-6629`, `golang.org/x/text@v0.14.0`, fixed in `v0.41.0`: crafted PRECIS nickname input can panic.
  - `GO-2026-5970`, `golang.org/x/text@v0.14.0`, fixed in `v0.39.0`: invalid UTF-8 can make normalization loop indefinitely.
- Full results: `/content/DiveeOI/tests/go-vuln/packages-mcp-built-in-diveeoi-mcp-verbose.log`, `/content/DiveeOI/tests/go-vuln/packages-mcp-built-in-opencode-db-reader-verbose.log`, `/content/DiveeOI/tests/go-vuln/tools-self-hosted-ci-verbose.log`. Summary result files without `-verbose` are in the same directory.

## Dependency reachability triage

- `@modelcontextprotocol/sdk@1.29.0` is directly used through `StreamableHTTPClientTransport` and `SSEClientTransport`. The source passes configured custom headers and an OAuth provider to those transports, and the `startAuth` path connects an OAuth provider over Streamable HTTP. The version is in the affected ranges of GHSA-6prh-2h8m-c8cw (cross-origin redirects can forward custom headers/request bodies) and GHSA-6qxp-vccf-f47h (MCP-server-selected OAuth authorization server). Both require a remote server/authorization flow with an untrusted destination; no malicious endpoint was contacted. Server-transport and experimental task advisories in this SDK audit were not tied to these client calls.
- Reviewed `patches/@modelcontextprotocol%2Fsdk@1.29.0.patch`; its changes cover client session recovery and callTool typing, not redirect policy or OAuth issuer validation. The patch does not mitigate the two SDK advisories above.
- `dompurify@3.3.1` is directly pinned by `@diveeoi/ui` and used to sanitize parsed Markdown before HTML insertion. GHSA-v2wj-7wpq-c8vv includes 3.3.1 in its affected range, with 3.3.2 fixed. Its described raw-text-context vector has not been tested against the component's normal `div.innerHTML` insertion context, so the package alert is not yet a reproduced app XSS.
- `cross-spawn@7.0.6` is a direct root catalog dependency and is called by the shared DB process spawner and server utility. GHSA-ghv9-86vm-4v8m affects Windows execution of non-`node_modules/.bin` batch files when arguments are attacker-controlled; shell-mode execution is explicitly outside the advisory. The audit has not shown a remote-controlled value reaching a vulnerable Windows batch command. Upstream fixed version: 7.1.0.
- `tar@7.5.17` resolves through the production `@npmcli/arborist` tree. The provider runtime calls `Npm.add(model.api.npm)` for a provider package not covered by `BUNDLED_PROVIDERS`; Npm reifies it through Arborist. GHSA-23hp-3jrh-7fpw affects `tar` through 7.5.18 and describes resource exhaustion from archive decompression/parse without a cumulative size/entry limit. This is a reachable package-processing path once an attacker-controlled non-bundled package is configured/selected; no malicious package archive was downloaded. `ignoreScripts: true` is not an archive-size control.
- `proxy-addr@2.0.7` is present through Express under the MCP SDK dependency tree. Application source imports the SDK's client transports and does not import Express; source search found no Express server construction. The IP spoofing advisory is therefore not attributed as a reachable app issue in this audit.
- `seroval@1.3.2` is a dependency of `solid-js` and has two critical `fromJSON()` deserialization advisories in the lock. The built app and server JavaScript bundles contained no `seroval` or `fromJSON` strings, and source search did not find direct serialization calls. This does not prove every loading path is absent, but no affected call path was established; keep it as a dependency-level alert pending deeper package/runtime reachability.
- Voice Python deployment inventory: tracked package files contain the Python worker scripts but no voice requirements/lock manifest. The gateway defaults to a path inside `packages/voice/.venv`, and `.gitignore` excludes that directory. `packages/voice/README.md` delegates provisioning to the operator. A clean-checkout worker-start probe remains pending; this source/configuration mismatch is recorded as F-48.
- Toolchain docs check: root `package.json` sets `packageManager` to Bun 1.4.5, but README.md, PROJECT_GUIDE.md, and AGENTS.md still describe Bun 1.3.14 as the pin. This can make documented setup diverge from CI and the audited lockfile workflow (F-49).

## Rust dependency audit attempt

- Installed `cargo-audit` 0.23.0 into `/tmp/diveeoi-audit-tools` on the Colab VM; installation exited 0 after 11m31s of compilation.
- The first scripted audit attempt was invalid: all three Cargo locks (Coenx native renderer, learning voice native crate, learning retrieval native crate) returned Cargo usage error `unexpected argument '--json' found`. No lockfile was scanned and no clean result is claimed.
- Corrected rerun started as managed process `f4caaf11-d62`, invoking the CLI as `cargo-audit audit --json` for each lock. It completed with exit 0 for all three locks:
  - `packages/coenx-video/native/coenx-video-native`: 0 vulnerabilities; yanked `pin-project-lite@0.2.17` warning.
  - `packages/learning/native/voice`: 0 vulnerabilities; yanked `pin-project-lite@0.2.18` warning.
  - `packages/learning/native/retrieval`: 0 vulnerabilities; yanked `pin-project-lite@0.2.17` warning and unmaintained `paste@1.0.15` (`RUSTSEC-2024-0436`).
- JSON reports are `/content/cargo-audit-coenx-video-native.json`, `/content/cargo-audit-voice.json`, and `/content/cargo-audit-retrieval.json`. The first malformed invocation remains documented above; it did not inspect the locks.

## Native Rust tests and clippy

- Started `cargo test --offline --locked` in `packages/coenx-video/native/coenx-video-native` with `CARGO_BUILD_JOBS=2`, logging to `/tmp/diveeoi-rust-coenx-tests.log` in Colab. The laptop-shell transport closed before the cell returned, so the process state and test result are unknown; inspect the remote log/process before rerunning. No pass/fail result is claimed.
- Recovered the VM log after the transport closed: Coenx compiled in 1m23s and the Rust test harness reports 16 passed, 0 failed, 0 ignored; no Cargo process remained. The output proves the test harness passed, but the HCM closure hid the wrapper's final process exit code; a cached rerun is being used to capture that exit status explicitly.
- Cached rerun: `cargo test --offline --locked` exited 0 in 0.4s, with 16 passed, 0 failed, and 0 ignored. Original full build/test log is `/tmp/diveeoi-rust-coenx-tests.log` in Colab.
- `cargo clippy --offline --locked -- -D warnings` exited 101 after about 41s. It reported only `clippy::too_many_arguments` at `src/render/effect.rs:730`: `apply_vignette` takes 8 parameters while the lint threshold is 7. This indicates the strict lint gate is red; it does not establish a runtime behavior bug. Full diagnostic is in the clippy command output from the audit session.
- Voice first attempt `cargo test --offline --locked` exited 101 before compilation because `anyhow v1.0.105` was not cached (`attempting to make an HTTP request, but --offline was specified`). No test harness ran; retry online using the exact locked versions.
- Voice online retry `cargo test --locked` exited 101 after 91.5s. Retrieved `/tmp/diveeoi-rust-voice-tests-online.log`: the linker fails with `rust-lld: error: unable to find library -lvosk`, so no test harness ran. This is missing native Vosk setup in the Colab VM, not a test assertion failure. Inspect the crate's build instructions and library search path before retrying.
- `packages/learning/native/voice/README.md` documents `scripts/fetch-models.sh` (Vosk models, `libvosk.so`, and Supertonic assets; about 2.2 GB total). `build.rs` adds the local `lib/` path and `$ORIGIN/../../lib` rpath only when `lib/libvosk.so` exists. For tests, fetch just the script-pinned official `vosk-api` v0.3.45 x86_64 release library into the remote clone's ignored `lib/` directory; models are not needed to link the test binary.
- Provisioned only the Vosk library for the retry: release URL is the exact v0.3.45 URL pinned in `scripts/fetch-models.sh`; downloaded ZIP 7,185,065 bytes, SHA-256 `bbdc8ed85c43979f6443142889770ea95cbfbc56cffb5c5dcd73afa875c5fbb2`; extracted `libvosk.so` 25,986,496 bytes, SHA-256 `85c4654de3acdeb99abab86eeb2a6e603927d37089597c0fcc33d8638dc2ccaf`, to the ignored clone path `packages/learning/native/voice/lib/`. `ldd` exited 0 and showed all required libraries resolved. No models were fetched; no local checkout files were touched.
- With `LD_LIBRARY_PATH` set to the clone's ignored `lib/`, `cargo test --locked` exited 0 in 2.4s. Cargo reports `running 0 tests`, so this validates build/linking only and no Voice native behavior. The compile also emitted dead-code warnings for `write_wav_file`, `timer`, `sanitize_filename`, and `TextToSpeech::batch`, plus an unused `rustfft` manifest dependency warning. Strict clippy is next.
- `cargo clippy --locked -- -D warnings` exited 101 in 3.4s on the cached check. It emitted 11 promoted diagnostics: redundant `serde_json` import; dead `write_wav_file`, `timer`, `sanitize_filename`, and `TextToSpeech::batch`; manual `div_ceil` at lines 259/277; manual clamp at 313; clone-to-slice at 700; redundant closure in `main.rs:85`; and constant-sized `chunks_exact` at `main.rs:209`. Cargo separately warns `rustfft` is an unused dependency. These are strict lint/build-quality failures, not reproduced runtime defects. Full output `/tmp/diveeoi-rust-voice-clippy.log` in Colab.
- Retrieval first attempt `cargo test --offline --locked` exited 101 before compilation because `ahash v0.8.12` was not cached. No tests ran; retry online with the locked version.
- Retrieval online `cargo test --locked` exited 0 after 84.3s total. It compiled the locked native crate in 1m23s and ran 17 unit tests: 17 passed, 0 failed, 0 ignored; harness time 0.89s. Full log `/tmp/diveeoi-rust-retrieval-tests-online.log` in Colab.
- `cargo clippy --offline --locked -- -D warnings` exited 101 after 28.7s. The only diagnostic is `clippy::collapsible_if` at `src/embed.rs:58:5`, in the nested executable-path discovery. This is a strict lint failure only; the retrieval unit tests pass. Full output `/tmp/diveeoi-rust-retrieval-clippy.log` in Colab.

## Python dependency audit attempt

- First attempt to create `/tmp/diveeoi-pip-audit-venv` on Colab failed before installing `pip-audit`: Python 3.13's `venv` called `ensurepip --upgrade --default-pip`, which exited nonzero. No requirements were resolved or scanned. Checking for the Ubuntu system Python and alternative isolated install methods before retry.
- Follow-up environment inspection found Python 3.13.18 with pip 26.2.2, `/usr/bin/python3.12` 3.12.3 without pip, and `uv` 0.13.12. Use `uv` to provision the scanner in an isolated cache/tool environment; do not use the repository's gitignored voice `.venv` or alter training requirements.
- `python3 -m compileall -q packages/learning/training packages/voice/python` completed with exit 0 in the clean Colab clone. This validates syntax/bytecode compilation only; it does not test runtime imports or execute ML/audio code.
- `uv pip compile --python-version 3.13 --extra-index-url https://download.pytorch.org/whl/cpu --no-annotate --no-header` resolved `packages/learning/training/requirements.txt` to 46 exact package versions in 1.17s. The generated file is `/tmp/diveeoi-training-resolved.txt` in the Colab VM; no wheels or repo files were installed/changed. A subsequent connector call to run `pip-audit --no-deps` returned an internal MCP error without a scan result; VM output/process state is being checked before retry.
- The follow-up `pip-audit --requirement /tmp/diveeoi-training-resolved.txt --no-deps --format json` invocation started, but pip-audit still created a temporary venv and failed in `/usr/lib/python3.13/venv/__init__.py` while running `ensurepip --upgrade --default-pip`. Exit 1; no JSON report and no advisory result. The failure is in scanner environment setup, not dependency resolution. Checking supported backend options and Python 3.12 venv availability; no package files were installed into the repo.
- `/usr/bin/python3.12 -m venv /tmp/diveeoi-venv-test-312` separately confirmed the image lacks `python3.12-venv` (`ensurepip is not available`). The venv failure is therefore image setup affecting both interpreters, not a training package finding. Checking the apt package cache for venv support before retry.
- Installed `python3.13-venv` version `3.13.18-1+noble1` only in the ephemeral Colab VM; install exited 0 and the Python 3.13 venv smoke check passed. The Colab clone and workspace remain untouched. Next, inspect pip-audit's `--no-deps` collection path to avoid installing the 46 resolved ML packages just to query advisories.
- Inspected the installed pip-audit `RequirementSource` implementation: `disable_pip=True` marks inputs frozen and skips pip dependency resolution; `no_deps=True` allows frozen input without hashes. Use the fully pinned 46-entry uv resolution with `--disable-pip --no-deps`, which avoids populating a resolver venv with multi-gigabyte ML wheels. One subsequent source excerpt call failed at the laptop connector and returned no additional source text; it does not affect dependency state.
- Initial uv-specific Python dependency audit: `uv tool run --from pip-audit pip-audit --requirement /tmp/diveeoi-training-resolved.txt --no-deps --disable-pip --format json` queried 46 exact entries and exited 1 with 13 records across 4 packages. The raw report is `/content/DiveeOI/tests/python/training-pip-audit.json` on the Colab VM. It listed `httpcore2==2.3.0`, `httpx2==2.3.0`, `idna==3.4`, and `setuptools==78.1.0`; 13 rows deduplicate to nine advisory IDs because PyPI advisory sources repeat entries for idna/setuptools. No vulnerable wheels were installed. This was specifically uv's `first-index` behavior with the PyTorch CPU extra index, not the project's documented pip resolver path.
- Dependency trace: `transformers==5.26.0` depends on `huggingface-hub==2.6.0`; PyPI metadata requires `httpx2>=2.0.0,<3`, and the initial tree makes `httpcore2==2.3.0` a child of `httpx2==2.3.0`. `teacher.py`, `train.py`, `colab_corpus.py`, `export.py`, `eval.py`, and `final_rag_verify.py` call `from_pretrained()`; `colab_corpus.py` also downloads a streamed dataset. These HTTP clients are used for training-time Hub/network activity, not the server runtime. PyPI showed published `httpx2==2.18.0`/`httpcore2==2.18.0`, meeting Python 3.13 and the Hub's open `<3` constraint, so the initial lock may reflect stale resolver metadata. Colab has no `PIP_INDEX_URL`, `UV_INDEX_URL`, or extra-index override set; rerun with `uv --refresh` and explicit PyPI before deciding whether this is a current finding.
- Index-resolution diagnostic: uv docs specify its default `first-index` strategy prioritizes extra indexes over the default index and limits each package to the first index containing it. The PyTorch CPU index's `idna` simple page lists only `idna-3.4`, explaining the old idna selection; a PyPI-only uv probe selected current `httpx2==2.18.0`, `httpcore2==2.18.0`, and `idna==3.21`. The training README uses pip rather than uv; its documented CPU-index pip dry-run below selected patched releases and its pip-audit was clean. Treat the vulnerable uv resolution as conditional on users applying uv's multi-index strategy, not as an app-runtime or documented pip-install exposure.
- Documented installer resolution: `python3 -m pip install --dry-run --ignore-installed --disable-pip-version-check --report /tmp/diveeoi-training-pip-report.json -r packages/learning/training/requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu` exited 0 on Colab Python 3.13.18. It generated 46 exact package/version entries in `/tmp/diveeoi-training-pip-resolved.txt` without installing artifacts. Resolved relevant packages were `httpx2==2.18.0`, `httpcore2==2.18.0`, `idna==3.21`, `setuptools==84.2.1`, and `huggingface-hub==2.6.0`.
- Documented installer vulnerability audit: `uv tool run --from pip-audit pip-audit --requirement /tmp/diveeoi-training-pip-resolved.txt --no-deps --disable-pip --format json` exited 0 and reported no known vulnerabilities across all 46 exact packages. JSON report: `/content/DiveeOI/tests/python/training-pip-audit-documented.json` in the Colab VM. This is an advisory-database snapshot for the resolved Python 3.13 package list, not a future guarantee; the source requirements remain unpinned.
- Full uv-only advisory inventory from the first-index CPU-extra-index resolution (13 service rows, 9 distinct advisory IDs):
  - `httpcore2==2.3.0`: PYSEC-2026-3844 / GHSA-7mj9-2mp8-4m2p / CVE-2026-84381, WSS TLS is skipped through SOCKS5; fixed in 2.10.0.
  - `httpx2==2.3.0`: PYSEC-2026-3849 / GHSA-pf96-p4fj-6566 / CVE-2026-84380 (conflicting Content-Length and Transfer-Encoding, fixed 2.11.0); PYSEC-2026-3848 / GHSA-h4x7-gw46-3wm6 / CVE-2026-84379 (multipart part-header injection, fixed 2.11.0); PYSEC-2026-3846 / GHSA-8xx6-hgc6-gc2m / CVE-2026-84382 (compressed-response memory amplification, fixed 2.12.0).
  - `idna==3.4`: PYSEC-2024-60 / GHSA-jjg7-2v4v-x38h / CVE-2024-3651 (crafted input CPU exhaustion, initial fix 3.7); PYSEC-2026-215 / GHSA-65pc-fj4g-8rjx / CVE-2026-45409 (incomplete initial fix, fixed 3.15).
  - `setuptools==78.1.0`: PYSEC-2025-49 / GHSA-5rjg-fvgr-3xxf / CVE-2025-47273 (PackageIndex path traversal, fixed 78.1.1); PYSEC-2026-3447 / GHSA-h35f-9h28-mq5c / CVE-2026-59890 (sdist MANIFEST exclusion bypass, fixed 83.0.0); GHSA-xmj3-9gf7-h52w (Windows legacy wheel install path escape, fixed 84.1.0). Raw JSON has duplicate source rows for some IDs; do not count those as distinct vulnerabilities.
- Interpretation: the above advisories are conditional on a user resolving the training requirements with uv and the broad PyTorch CPU extra index; they do not affect application runtime and were absent from the project's documented pip resolution. Under that uv mode, constrain the CPU index to the Torch package rather than applying it as a globally higher-priority index. No requirements or index configuration files were modified.


## 2026-12-07 current-tree verification

- Root monorepo typecheck: bun run typecheck --concurrency=1 — exit 0, 16/16 Turbo tasks across 17 workspaces. Turbo 2.9.14 emitted a non-fatal warning parsing Bun 1.4.5 bun.lock workspace metadata; the workspace list was still resolved and all tasks passed.
- Frozen install: bun install --frozen-lockfile --offline — exit 0, no lockfile changes.
- Bun audit: bun audit --json — exit 0, 0 advisories.
- Test suites: DB 1,143 passed; Learning 334 passed / 1 skipped; Memory 14 passed; Coenx 169 passed; UI 83 passed; Voice 37 passed. Coenx native MP4 tests 8/8 passed. DB migration/location subset 18/18 passed.
- Voice standalone executable: packaged Bun binary launched from a staged voice-data directory; /healthz returned ok and unauthenticated internal audio-render POST returned 401.
- Webhook network policy: a local HTTP server confirmed the request used the explicitly pinned IP, retained the URL hostname/port in Host, delivered the expected body and returned the expected response. Earlier helper smoke also rejected private/reserved and mixed DNS answers.
- Colab account: 0.00 compute units, no active sessions. External model-training and quality benchmarks not run.
- Local browser E2E: server and Vite child processes entered uninterruptible D state before listening; stopped. Full getUserMedia-to-session-to-LLM-to-audio playback remains unverified.
- Current-target production build not yet run at the time of this record. No commit/push/merge performed.


## 2026-12-07 SDK and root build gate

- packages/sdk standalone build: exit 0. @hey-api/openapi-ts 0.99.0 generated the v2 client; current SSE return type was already fixed by the generator and the idempotent script accepted it; compatibility alias now exports generated FileSystemEntryEncoded as LocationFileSystemEntry. SDK tsc passed and openapi.json was cleaned.
- Root low-memory current-target build was not completed. Initial attempt failed because the SDK script expected a legacy SSE signature. That patch was fixed. Retry got past plugin and http-recorder (2 successful/cached tasks), then stalled in generate-openapi.ts in Linux D-state during global storage saturation (I/O PSI ~83% some / ~72% full; CPU iowait 76%). Turbo was stopped. No app/server production bundle claim is made.


- Two further low-memory single-concurrency root build attempts after the SDK patch fix reproduced the same host-level blocker almost immediately: packages/server/script/generate-openapi.ts entered Linux D-state; I/O PSI remained above 55% (earlier CPU iowait peak ~76%). Both Turbo runs were stopped. No app/server bundle result. The standalone SDK build passed after its generated output/compatibility alias changes; root typecheck was not rerun after this last codegen (SDK tsc did pass).
