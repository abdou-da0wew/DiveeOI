import { Database } from "@diveeoi/db/database/database"
import {
  create as createSessionArtifact,
  list as listSessionArtifacts,
  read as readSessionArtifact,
  remove as removeSessionArtifact,
} from "@diveeoi/db/session/artifact-store"
import { Global } from "@diveeoi/db/global"
import { Effect, Exit, Schema, Stream } from "effect"
import { lookup } from "mime-types"
import { mkdir, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { prepareCoenxSandboxDocs } from "./coenx-sandbox-docs"
import { EventV2Bridge } from "@/event-v2-bridge"
import { InstanceState } from "@/effect/instance-state"
import { Session } from "@/session/session"
import * as Tool from "./tool"
import {
  createCoenxSandboxMounts,
  disposeCoenxSandboxRun,
  disposeCoenxSandboxSession,
  normalizeCoenxVirtualPath,
  recoverCoenxSandboxStorage,
  runCoenxSandboxCommand,
} from "./coenx-sandbox-runtime"

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000

async function workspaceRoot(input: { directory: string; worktree: string; remote?: unknown }) {
  if (input.remote) throw new Error("Local Coenx sandbox execution is unavailable for remote SSH workspaces.")
  if (
    input.directory === "/" ||
    input.worktree === "/" ||
    input.directory.includes("/$bunfs") ||
    input.worktree.includes("/$bunfs")
  ) {
    throw new Error("Coenx sandbox execution requires a real local project workspace.")
  }
  const [directory, worktree] = await Promise.all([realpath(input.directory), realpath(input.worktree)])
  const relative = path.relative(worktree, directory)
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("Coenx sandbox workspace is outside its active worktree.")
  }
  return directory
}

export function materializeCoenxSandboxInputs(
  db: Database.Interface["db"],
  storageRoot: string,
  sessionID: string,
  inputDirectory: string,
) {
  return Effect.gen(function* () {
    const records = yield* listSessionArtifacts(db, sessionID)
    for (const record of records) {
      if (
        (record.source_kind !== "attachment" && record.source_kind !== "user_upload") ||
        !record.virtual_path.startsWith("/inputs/")
      ) {
        continue
      }
      const virtualPath = normalizeCoenxVirtualPath(record.virtual_path)
      const relative = virtualPath.slice("/inputs/".length)
      const destination = path.resolve(inputDirectory, relative)
      const prefix = path.resolve(inputDirectory) + path.sep
      if (!destination.startsWith(prefix)) throw new Error("Attachment path escaped the read-only inputs mount.")
      const parent = path.dirname(destination)
      yield* Effect.tryPromise({
        try: () => mkdir(parent, { recursive: true, mode: 0o700 }),
        catch: (error) => (error instanceof Error ? error : new Error(String(error))),
      })
      const stored = yield* readSessionArtifact(db, storageRoot, sessionID, record.id)
      yield* Effect.tryPromise({
        try: () => writeFile(destination, stored.bytes, { flag: "wx", mode: 0o400 }),
        catch: (error) => (error instanceof Error ? error : new Error(String(error))),
      })
    }
  })
}

export const CoenxSandboxExecParameters = Schema.Struct({
  command: Schema.String,
  cwd: Schema.optional(Schema.String),
  timeoutMs: Schema.optional(Schema.Number),
})

type Metadata = {
  exitCode: number
  timedOut: boolean
  outputTruncated: boolean
  artifacts: Array<{
    artifactId: string
    virtualPath: string
    sha256: string
    mimeType: string
    sizeBytes: number
  }>
}

export const CoenxSandboxExecTool = Tool.define(
  "coenx_sandbox_exec",
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    const events = yield* EventV2Bridge.Service
    const storageRoot = path.join(Global.Path.data, "session-artifacts")
    const mountsRoot = path.join(Global.Path.tmp, "coenx-sandbox")
    const docsRoot = path.join(Global.Path.config, "coenx", "docs")

    yield* Effect.tryPromise({
      try: () => recoverCoenxSandboxStorage(mountsRoot),
      catch: (error) => (error instanceof Error ? error : new Error(String(error))),
    }).pipe(Effect.orDie)

    yield* Effect.forkScoped(
      events.subscribe(Session.Event.Deleted).pipe(
        Stream.runForEach((event) => {
          const sessionID = event.data.sessionID
          return Effect.tryPromise({
            try: () => disposeCoenxSandboxSession(mountsRoot, sessionID),
            catch: (error) => (error instanceof Error ? error : new Error(String(error))),
          }).pipe(
            Effect.catch((error) => Effect.logWarning("coenx.sandbox.session_cleanup_failed", { error, sessionID })),
          )
        }),
      ),
    )

    return {
      description:
        "Run a POSIX command only inside the Coenx OS sandbox. Virtual mounts: /workspace (read-only project), /inputs (read-only session attachments), /docs (read-only internal docs), /artifacts (writable 64 MiB size-limited temporary filesystem), and private 32 MiB /tmp. Write generated files under /artifacts; they are transferred over a private output channel into the session artifact catalog and returned by artifact ID, never by host path. Output import is limited to 64 MiB and 128 files per call; the catalog enforces a 1 GiB per-session quota. Runtime limits: 1 GiB virtual address space, 120 CPU seconds, 256 open file descriptors, 64 MiB maximum file size, 30 second default wall timeout (120 seconds maximum). Network, host home, sibling sessions, host devices, and host filesystem paths are not mounted. Linux Bubblewrap and prlimit are required; execution fails closed when isolation is unavailable. This is separate from the normal shell and filesystem tools.",
      parameters: CoenxSandboxExecParameters,
      execute: (input, ctx) =>
        Effect.scoped(
          Effect.gen(function* () {
            const instance = yield* InstanceState.context
            const result = yield* Effect.tryPromise({
              try: async () => {
                const workspace = await workspaceRoot(instance)
                const docs = await prepareCoenxSandboxDocs(docsRoot)
                const mounts = await createCoenxSandboxMounts({
                  storageRoot: mountsRoot,
                  sessionID: ctx.sessionID,
                  workspace,
                  docs,
                })
                return { mounts }
              },
              catch: (error) => (error instanceof Error ? error : new Error(String(error))),
            })
            const mounts = result.mounts
            yield* Effect.acquireRelease(Effect.succeed(mounts), (value) =>
              Effect.tryPromise({
                try: () => disposeCoenxSandboxRun(value),
                catch: (error) => (error instanceof Error ? error : new Error(String(error))),
              }).pipe(Effect.orDie),
            )

            yield* materializeCoenxSandboxInputs(db, storageRoot, ctx.sessionID, mounts.inputs).pipe(Effect.orDie)

            const run = yield* Effect.tryPromise({
              try: () =>
                runCoenxSandboxCommand({
                  mounts,
                  command: input.command,
                  cwd: input.cwd,
                  timeoutMs: input.timeoutMs,
                  signal: ctx.abort,
                }),
              catch: (error) => (error instanceof Error ? error : new Error(String(error))),
            })

            const outputFiles = run.files
            const artifactNamespace = randomUUID()
            const created: Metadata["artifacts"] = []
            for (const file of outputFiles) {
              const virtualPath = normalizeCoenxVirtualPath(
                `/artifacts/${artifactNamespace}/${file.relativePath.replaceAll(path.sep, "/")}`,
              )
              const result = yield* Effect.exit(
                createSessionArtifact(db, storageRoot, {
                  sessionID: ctx.sessionID,
                  virtualPath,
                  bytes: file.bytes,
                  mimeType: lookup(file.relativePath) || "application/octet-stream",
                  sourceKind: "tool_output",
                  sourceTool: "coenx_sandbox_exec",
                  originalName: path.basename(file.relativePath),
                  retentionUntil: Date.now() + RETENTION_MS,
                  metadata: { exitCode: run.exitCode, timedOut: run.timedOut },
                }),
              )
              if (Exit.isFailure(result)) {
                yield* Effect.forEach(
                  created,
                  (artifact) =>
                    removeSessionArtifact(db, storageRoot, ctx.sessionID, artifact.artifactId).pipe(Effect.orDie),
                  { discard: true },
                )
                return yield* Effect.failCause(result.cause).pipe(Effect.orDie)
              }
              const record = result.value
              created.push({
                artifactId: record.id,
                virtualPath: record.virtual_path,
                sha256: record.sha256,
                mimeType: record.mime_type,
                sizeBytes: record.size_bytes,
              })
            }

            const output = [
              `Exit code: ${run.exitCode}`,
              ...(run.timedOut ? ["The sandbox command exceeded its timeout and was terminated."] : []),
              ...(run.outputTruncated ? ["Command output was truncated at the configured safety limit."] : []),
              run.stdout ? `STDOUT:\n${run.stdout}` : "",
              run.stderr ? `STDERR:\n${run.stderr}` : "",
              created.length
                ? `Generated artifacts:\n${created.map((item) => `- ${item.virtualPath} (${item.sizeBytes} bytes, ${item.sha256})`).join("\n")}`
                : "No generated files were produced.",
            ]
              .filter(Boolean)
              .join("\n\n")

            return {
              title: "Run Coenx sandbox command",
              output,
              metadata: {
                exitCode: run.exitCode,
                timedOut: run.timedOut,
                outputTruncated: run.outputTruncated,
                artifacts: created,
              } satisfies Metadata,
            }
          }),
        ).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof CoenxSandboxExecParameters, Metadata>
  }),
)

export * as CoenxSandboxExec from "./coenx-sandbox"
