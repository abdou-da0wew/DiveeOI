# Coenx sandbox threat model and platform/process contract

**Document ID:** COX-SANDBOX-001  
**Contract version:** 1.0.0  
**Tracker item:** COX-1.7  
**Status:** Engineering security specification  
**Reviewed:** 2026-12-13

## 1. Purpose

Define the threat model and minimum security contract for agent-generated commands and generated artifacts. The sandbox must isolate a command from host files, user secrets, other sessions, network interfaces, host devices and unrelated processes. The required behavior is fail-closed.

This is a specification of required controls. It does not assert that every quota in this document is already enforced; gaps are listed explicitly.

## 2. Security goals

1. A command receives only the virtual inputs explicitly assigned to its session.
2. The command cannot read or write the user's host home, credentials, sibling sessions, source outside the selected workspace, or protected host files.
3. The command cannot access the host network, host devices, host IPC namespaces, or other users' processes.
4. Outputs are imported as validated immutable artifacts owned by the invoking session.
5. Every path is normalized and checked against its assigned virtual mount after resolving symlinks.
6. Resource exhaustion is bounded and visible.
7. If isolation cannot be proven, the tool refuses to execute.
8. Ordinary filesystem tools and Coenx artifact APIs remain separate; sandbox output is not a privileged path into the host filesystem.

## 3. Threat actors and assets

### Threat actors
- malicious or malformed agent-generated shell commands;
- user-supplied scripts, projects, media and attachments that exploit parsers or command-line tools;
- compromised media utilities or transitive libraries;
- hostile project symlinks, device nodes, FIFOs or archive paths;
- buggy artifact import/cleanup logic;
- concurrent sessions attempting to cross-read or exhaust shared storage;
- remote workspace metadata attempting to force local host access.

### Protected assets
- host home and configuration directories;
- environment variables, server credentials, API keys and authentication caches;
- source repositories outside the selected workspace;
- sibling session artifacts and inputs;
- host devices, sockets, network interfaces and process state;
- application DBs, auth/session DBs and internal docs;
- user-generated and generated artifacts;
- integrity of public .coenx4 package contents.

## 4. Trust boundaries

| Boundary | Trusted side | Untrusted side | Required control |
|---|---|---|---|
| Agent to tool | typed tool input validator | command string and cwd | strict schema, normalization, bounds |
| Supervisor to command | host supervisor | child process tree | separate namespaces, resource limits, lifecycle management |
| Host to workspace | mounted project snapshot | project contents | read-only bind, symlink checks |
| Session input to command | artifact catalog | attachment bytes/names | session authorization, read-only staging, path containment |
| Command to artifact catalog | private output channel | generated files | path/type/size/hash validation, quota reservation |
| Session A to session B | catalog authorization | guessed IDs/paths | session ownership check and isolated mounts |
| Container to host | kernel isolation boundary | sandbox process | namespace/mount restrictions, no host fallback |
| Runtime to public package | allowlisted manifest fields | private metadata | schema allowlist and redaction |

## 5. Approved virtual filesystem

Every local Linux sandbox has exactly these standard mounts:

| Virtual path | Permission | Purpose |
|---|---|---|
| /workspace | read-only | active project/worktree snapshot |
| /inputs | read-only | explicit attachments/user-upload artifacts for this session |
| /docs | read-only | reviewed internal docs |
| /artifacts | writable, bounded tmpfs | generated output staging |
| /tmp | writable, private, bounded tmpfs | scratch data discarded after command |

No host root, home, config, credentials, devices, sockets, process namespace, sibling session root, or host runtime cache is mounted.

A custom mount requires an explicit versioned capability and review. It may not silently extend the standard mount set.

## 6. Process contract

### Lifecycle
1. Validate request schema, session identity, cwd and timeout.
2. Verify Linux platform and required Bubblewrap/prlimit facilities.
3. Resolve real workspace root and reject remote/synthetic/BunFS roots.
4. Create a unique per-run mount root under the hashed per-session storage area.
5. Materialize approved attachment artifacts into the inputs mount read-only.
6. Construct namespace/mount environment and apply resource limits before executing the command.
7. Start only the configured POSIX shell command inside the sandbox.
8. Capture bounded stdout/stderr and exit/timing status.
9. Validate the output tree without following symlinks outside /artifacts.
10. Reserve session quota, import bytes into immutable artifact storage, release or commit reservation atomically.
11. Dispose run mounts and temporary storage on success, error, timeout, cancellation or crash recovery.

### Command process tree
- Shell and descendants stay in the same namespace/resource boundary.
- Child processes inherit resource limits and lose privilege.
- Process creation, signals, open FDs and wait/reap behavior are supervisor-controlled.
- Termination kills the entire child process group/tree, not only the shell parent.
- No daemonized descendant may outlive the run.
- The supervisor records process identity (PID plus start identity) for stale-run cleanup; PID reuse alone is not sufficient identity.

### Process-count limit

The repository's current sandbox status explicitly notes that a separate process-count ceiling is not enforced. This is a required release gate, not an optional optimization.

Target ceilings:
- maximum total live processes in one sandbox run: 64;
- maximum concurrently active runs per session: 4;
- maximum concurrent runs per host: configured adaptive cap, with a hard upper bound of 8 on constrained hosts;
- child process creation must fail before exceeding the run limit;
- process-count usage must be surfaced in diagnostics and tests.

If the chosen kernel/Bubblewrap mechanism cannot enforce the process limit on a platform, the tool must either use a reviewed OS-native process-group/cgroup mechanism or explicitly disable that sandbox execution mode. It must not silently claim the quota is enforced.

## 7. Resource quotas

The current implementation's stated limits provide the baseline:

| Resource | Current stated limit | Required contract |
|---|---:|---|
| Default wall timeout | 30 seconds | configurable within [1,120] seconds |
| Maximum wall timeout | 120 seconds | hard stop |
| CPU time | 120 seconds | enforced on process tree |
| Virtual address space | 1 GiB | enforced |
| Open file descriptors | 256 | enforced |
| Maximum individual file size | 64 MiB | enforced |
| Writable /artifacts tmpfs | 64 MiB | enforced |
| Writable /tmp tmpfs | 32 MiB | enforced |
| Import output per call | 64 MiB / 128 files | enforced |
| Per-session artifact catalog quota | 1 GiB | atomic reservation and accounting |
| Run count per session | 4 | enforcement required |
| Process count per run | 64 | enforcement gap to close |

Quota values may be lowered by host pressure or user policy, but may not be increased beyond the hard platform cap without a versioned security decision.

## 8. Platform support matrix

| Platform/execution target | Required behavior |
|---|---|
| Linux local workspace with Bubblewrap + prlimit and verified namespace support | supported after all quotas and tests pass |
| Linux without Bubblewrap | unavailable; refuse execution |
| Linux without required namespace/mount permissions | unavailable; refuse execution |
| macOS local | unavailable until a separately reviewed OS sandbox implementation exists |
| Windows local | unavailable until a separately reviewed OS sandbox implementation exists |
| Remote SSH workspace | unavailable for local Bubblewrap tool; do not redirect command to host shell |
| Packaged Linux server | supported only after packaged-binary startup and isolation parity tests pass |
| CI/containerized Linux | supported only if nested namespaces and required kernel features are present and probed |

A capability probe is not proof that the actual command executes under the requested restrictions. The real command smoke must inspect namespaces/mounts and negative-access behavior.

## 9. Threat-specific controls

### Path traversal and symlinks
- reject NUL, backslash where not allowed, empty segments, dot/dot-dot, absolute escape and malformed virtual paths;
- resolve real paths within each approved mount before opening;
- reject symlinks and special files in output staging;
- reject output paths that resolve outside /artifacts;
- enforce containment both before and after creation/rename.

### Network and host access
- separate network namespace with no default route and no host sockets;
- no host devices or /dev passthrough except minimal private device nodes required to execute;
- no host proc/sys mounts;
- no inherited secrets in environment;
- no host runtime cache mounts;
- deny-network and host-home probes must be part of regression suite.

### Artifact import and ownership
- session ID must come from authenticated tool context, never command input;
- catalog APIs authorize the session on every list/read/delete/upload;
- hashes are computed over imported bytes;
- storage is immutable after registration;
- quota reservation is atomic and concurrent-safe;
- cleanup releases expired reservations and stale staging data;
- output errors must not leave a partially registered artifact.

### Denial of service
- enforce wall/CPU/memory/fd/file/output/process caps;
- terminate whole process tree on timeout/cancellation;
- protect server health with a bounded semaphore;
- do not let sandbox output/log buffering grow unbounded;
- adapt concurrency under host memory pressure.

## 10. Logging and observability

Record:
- opaque run/session correlation IDs;
- requested virtual cwd (not absolute host root);
- timeout and quota profile;
- namespace/feature probe result;
- exit code, timeout/cancel state;
- stdout/stderr truncation metadata;
- output artifact IDs, virtual paths, hashes, MIME types and sizes;
- quota reservation/result and cleanup outcome.

Never log raw environment secrets, auth headers, private attachment bodies, internal prompts, or host file contents. Absolute host storage paths are operator-only and must not be returned to the agent.

## 11. Failure policy

Fail closed on:
- unsupported platform;
- failed namespace or bind-mount setup;
- missing Bubblewrap/prlimit or unusable user namespaces;
- unexpected mount inventory;
- missing process/resource limit;
- invalid session ownership;
- output symlink escape or special file;
- quota reserve/import failure;
- supervisor recovery ambiguity;
- remote or synthetic workspace context.

Never use a plain spawn/cwd change as a degraded fallback.

## 12. Required tests

Positive:
- command reads workspace and docs;
- command reads explicit inputs;
- command writes only to /artifacts and /tmp;
- output imported as artifact ID and readable by the same session;
- concurrent runs use unique mount roots.

Negative:
- read /home, sibling project, sibling artifact, device, host socket, proc process data and network;
- write workspace, inputs, docs, host files and symlink targets;
- path traversal, absolute paths, symlink escape and special files;
- exceed process, memory, CPU, FD, wall, file, tmpfs, output and session quota caps;
- fork daemon, ignore TERM, orphan child process and crash supervisor;
- unauthorized session access;
- package binary missing dependencies or Bubblewrap capabilities.

Run the same negative/positive suite through Bun development and packaged Linux binary. An independent runtime smoke is required for each packaged release.

**COX-1.7 completion boundary:** threat model and process/platform contract specified. The explicit process-count ceiling is a known unimplemented enforcement gap and must remain a release blocker until implementation and tests pass.
