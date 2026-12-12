# Coenx Phase 0 — Bubblewrap isolation prototype

**Captured:** 2026-12-12 13:30 EET
**Host:** Ubuntu Linux, kernel `7.0.0-48-generic`
**Bubblewrap:** `0.11.1` at `/usr/bin/bwrap`

## Result

**Result: PASS — local prototype.**

A Bubblewrap process was launched with isolated user, mount, PID, IPC, UTS and network namespaces, all capabilities dropped, a read-only project input mount, a writable artifact mount, private `/tmp`, fresh `/proc` and `/dev`, and no host home or device mounts.

The automated regression `packages/server/test/tool/coenx-sandbox-prototype.test.ts` exercises the same mount layout and proves:

- A workspace input file is readable.
- Creating a file under `/workspace` fails; the host workspace remains unchanged.
- Creating `/artifacts/output.bin` succeeds and is visible on the host artifact mount.
- `/home` and `/dev/disk` are not visible inside the sandbox.
- `/proc/net/route` is empty in the isolated network namespace.
- `/tmp` is writable but private to the sandbox.
- The sandbox network namespace identifier differs from the host network namespace identifier.

The test passed on this host: **1 passed, 0 failed, 4 assertions**. Server typecheck, Oxlint (0 warnings/errors), and Prettier check also passed.

## Runtime availability and fail-closed policy

Bubblewrap is available on this host. The direct `unshare -Ur true` probe failed with `Operation not permitted`, while Bubblewrap's actual `--unshare-all` launch succeeded. Therefore, a standalone `unshare` probe is not a valid substitute for probing the exact Bubblewrap invocation and mount contract.

The required runtime policy is:

1. Resolve the Bubblewrap executable from a trusted configured/system path; do not execute a user-provided arbitrary binary.
2. Run a bounded startup capability probe using the exact namespace and mount features needed by the supervisor.
3. Treat missing Bubblewrap, unsupported namespaces, denied mounts, failed namespace creation, or failed isolation assertions as `sandbox_unavailable`.
4. Reject shell/process execution with a typed error. Never fall back to host `spawn`, a plain working-directory change, or a weaker isolation mode.
5. Keep file-only operations available only when they independently enforce the session mount policy; do not silently turn a failed shell sandbox into unrestricted filesystem access.

This policy is a design requirement, not yet a runtime implementation. The current server command runner has not been routed through this Bubblewrap supervisor.

## Limits and next work

This is a local Linux prototype, not a supported-platform matrix. It does not yet test compiled server binaries, Windows/macOS behavior, namespace restrictions on other kernels/container hosts, cgroup resource limits, mount quotas, concurrent sessions, process-tree cleanup, artifact retention, or restart recovery.

The prototype proves the essential mount and namespace primitives needed for COX-0.5.6. COX-0.5.7 must implement the per-session supervisor; COX-0.5.9/0.5.10 must route actual commands and read-only attachment/writable artifact mounts through it; COX-0.5.12 must repeat the checks in the compiled server.
