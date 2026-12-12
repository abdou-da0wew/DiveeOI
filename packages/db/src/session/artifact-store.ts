import { createHash, randomUUID } from "node:crypto"
import { lstat, mkdir, open, readFile, realpath, rename, stat, unlink } from "node:fs/promises"
import path from "node:path"
import { and, asc, eq } from "drizzle-orm"
import { Effect } from "effect"
import type { Database } from "../database/database"
import { SessionArtifactTable } from "./artifact.sql"
import type { SessionArtifact } from "./artifact"

type DatabaseService = Database.Interface["db"]
type ArtifactRow = typeof SessionArtifactTable.$inferSelect

export interface CreateInput {
  readonly sessionID: string
  readonly virtualPath: string
  readonly bytes: Uint8Array
  readonly mimeType: string
  readonly sourceKind: SessionArtifact.SourceKind
  readonly sourceTool?: string
  readonly sourceArtifactID?: string
  readonly originalName?: string
  readonly retentionUntil?: number
  readonly metadata?: SessionArtifact.Metadata
}

export interface StoredArtifact {
  readonly record: ArtifactRow
  readonly bytes: Uint8Array
}

const within = (root: string, candidate: string) => {
  const relative = path.relative(root, candidate)
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

export function normalizeVirtualPath(value: string): string {
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    value.includes("\0") ||
    !(value.startsWith("/inputs/") || value.startsWith("/artifacts/"))
  ) {
    throw new Error("Artifact virtual path must be inside /inputs or /artifacts.")
  }
  const segments = value.slice(1).split("/")
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error("Artifact virtual path contains an invalid path segment.")
  }
  return value
}

async function prepareSessionDirectory(storageRoot: string, sessionID: string) {
  if (!path.isAbsolute(storageRoot) || !sessionID)
    throw new Error("Artifact storage requires an absolute root and session ID.")
  await mkdir(storageRoot, { recursive: true, mode: 0o700 })
  const rootInfo = await lstat(storageRoot)
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory())
    throw new Error("Artifact storage root must be a real directory.")
  const root = await realpath(storageRoot)
  const sessionKey = createHash("sha256").update(sessionID).digest("hex")
  const directory = path.join(root, sessionKey)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const directoryInfo = await lstat(directory)
  if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory()) {
    throw new Error("Artifact session storage must be a real directory.")
  }
  const canonical = await realpath(directory)
  if (!within(root, canonical)) throw new Error("Artifact session storage resolves outside its root.")
  return { root, directory: canonical, sessionKey }
}

async function resolveStoredFile(storageRoot: string, storageKey: string) {
  if (!storageKey || path.isAbsolute(storageKey) || storageKey.includes("\\")) {
    throw new Error("Artifact storage key is invalid.")
  }
  const segments = storageKey.split("/")
  if (segments.length !== 2 || segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error("Artifact storage key is invalid.")
  }
  const root = await realpath(storageRoot)
  const candidate = path.resolve(root, ...segments)
  if (!within(root, candidate)) throw new Error("Artifact storage key resolves outside its root.")
  const canonical = await realpath(candidate)
  if (!within(root, canonical)) throw new Error("Artifact storage file resolves outside its root.")
  const info = await stat(canonical)
  if (!info.isFile()) throw new Error("Artifact storage target is not a regular file.")
  return canonical
}

export const MAX_ARTIFACT_BYTES = 256 * 1024 * 1024

export const create = Effect.fn("SessionArtifactStore.create")(function* (
  db: DatabaseService,
  storageRoot: string,
  input: CreateInput,
) {
  const virtualPath = yield* Effect.try({
    try: () => normalizeVirtualPath(input.virtualPath),
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
  if (!(input.bytes instanceof Uint8Array)) return yield* Effect.fail(new Error("Artifact content must be bytes."))
  if (!input.mimeType.trim()) return yield* Effect.fail(new Error("Artifact MIME type is required."))
  if (input.bytes.byteLength > MAX_ARTIFACT_BYTES) {
    return yield* Effect.fail(new Error("Artifact exceeds the 256 MiB per-file limit."))
  }

  const id = `art_${randomUUID()}`
  const createdAt = Date.now()
  const sha256 = createHash("sha256").update(input.bytes).digest("hex")
  const prepared = yield* Effect.tryPromise({
    try: async () => {
      const { directory, sessionKey } = await prepareSessionDirectory(storageRoot, input.sessionID)
      const staging = path.join(directory, `.${id}.staging`)
      const target = path.join(directory, id)
      const handle = await open(staging, "wx", 0o600)
      try {
        await handle.writeFile(input.bytes)
        await handle.sync()
      } catch (error) {
        await handle.close().catch(() => undefined)
        await unlink(staging).catch(() => undefined)
        throw error
      }
      await handle.close()
      await rename(staging, target)
      return { storageKey: `${sessionKey}/${id}`, target }
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })

  const record = yield* db
    .insert(SessionArtifactTable)
    .values({
      id,
      session_id: input.sessionID,
      virtual_path: virtualPath,
      storage_key: prepared.storageKey,
      sha256,
      mime_type: input.mimeType,
      size_bytes: input.bytes.byteLength,
      source_kind: input.sourceKind,
      source_tool: input.sourceTool,
      source_artifact_id: input.sourceArtifactID,
      original_name: input.originalName,
      retention_state: "active",
      created_at: createdAt,
      finalized_at: createdAt,
      retention_until: input.retentionUntil,
      metadata: input.metadata ?? {},
    })
    .returning()
    .get()
    .pipe(
      Effect.orDie,
      Effect.catchDefect((defect) =>
        Effect.tryPromise({ try: () => unlink(prepared.target), catch: () => undefined }).pipe(
          Effect.ignore,
          Effect.andThen(Effect.die(defect)),
        ),
      ),
    )
  return record
})

export const list = Effect.fn("SessionArtifactStore.list")(function* (db: DatabaseService, sessionID: string) {
  return yield* db
    .select()
    .from(SessionArtifactTable)
    .where(and(eq(SessionArtifactTable.session_id, sessionID), eq(SessionArtifactTable.retention_state, "active")))
    .orderBy(asc(SessionArtifactTable.created_at), asc(SessionArtifactTable.id))
    .pipe(Effect.orDie)
})

export const read = Effect.fn("SessionArtifactStore.read")(function* (
  db: DatabaseService,
  storageRoot: string,
  sessionID: string,
  artifactID: string,
) {
  const record = yield* db
    .select()
    .from(SessionArtifactTable)
    .where(
      and(
        eq(SessionArtifactTable.id, artifactID),
        eq(SessionArtifactTable.session_id, sessionID),
        eq(SessionArtifactTable.retention_state, "active"),
      ),
    )
    .get()
    .pipe(Effect.orDie)
  if (!record) return yield* Effect.fail(new Error("Artifact was not found in this session."))

  const content = yield* Effect.tryPromise({
    try: async () => {
      const file = await resolveStoredFile(storageRoot, record.storage_key)
      return new Uint8Array(await readFile(file))
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
  const sha256 = createHash("sha256").update(content).digest("hex")
  if (content.byteLength !== record.size_bytes || sha256 !== record.sha256) {
    yield* db
      .update(SessionArtifactTable)
      .set({ retention_state: "corrupt" })
      .where(eq(SessionArtifactTable.id, record.id))
      .pipe(Effect.orDie)
    return yield* Effect.fail(new Error("Artifact integrity check failed; the artifact was quarantined."))
  }
  return { record, bytes: content }
})
