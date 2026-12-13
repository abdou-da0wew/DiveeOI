import { createHash, randomUUID } from "node:crypto"
import { lstat, mkdir, open, readFile, readdir, realpath, rename, stat, unlink } from "node:fs/promises"
import path from "node:path"
import { and, asc, eq, sql } from "drizzle-orm"
import { Effect } from "effect"
import type { Database } from "../database/database"
import { SessionArtifactReservationTable, SessionArtifactTable } from "./artifact.sql"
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
export const MAX_SESSION_ARTIFACT_BYTES = 1024 * 1024 * 1024
export const ARTIFACT_RESERVATION_TTL_MS = 5 * 60 * 1000

export const releaseReservation = Effect.fn("SessionArtifactStore.releaseReservation")(function* (
  db: DatabaseService,
  reservationID: string,
) {
  yield* db
    .delete(SessionArtifactReservationTable)
    .where(eq(SessionArtifactReservationTable.id, reservationID))
    .pipe(Effect.orDie)
})

export const reserve = Effect.fn("SessionArtifactStore.reserve")(function* (
  db: DatabaseService,
  sessionID: string,
  bytes: number,
  options: { readonly now?: number; readonly ttlMs?: number; readonly quotaBytes?: number } = {},
) {
  const now = options.now ?? Date.now()
  const ttlMs = options.ttlMs ?? ARTIFACT_RESERVATION_TTL_MS
  const quotaBytes = options.quotaBytes ?? MAX_SESSION_ARTIFACT_BYTES
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > MAX_ARTIFACT_BYTES) {
    return yield* Effect.fail(new Error("Artifact reservation size is invalid."))
  }
  if (!Number.isSafeInteger(quotaBytes) || quotaBytes <= 0 || bytes > quotaBytes) {
    return yield* Effect.fail(new Error("Artifact exceeds the session storage quota."))
  }
  const id = `ares_${randomUUID()}`
  const expiresAt = now + Math.max(1_000, ttlMs)
  yield* db
    .delete(SessionArtifactReservationTable)
    .where(
      and(
        eq(SessionArtifactReservationTable.session_id, sessionID),
        sql`${SessionArtifactReservationTable.expires_at} <= ${now}`,
      ),
    )
    .pipe(Effect.orDie)

  // One INSERT ... SELECT is the quota gate. SQLite serializes competing writes,
  // so two concurrent reservations cannot both spend the same remaining bytes.
  yield* db.run(sql`
    INSERT INTO session_artifact_reservation (id, session_id, reserved_bytes, created_at, expires_at)
    SELECT ${id}, ${sessionID}, ${bytes}, ${now}, ${expiresAt}
    WHERE
      (SELECT COALESCE(SUM(size_bytes), 0) FROM session_artifact
        WHERE session_id = ${sessionID} AND retention_state IN ('active', 'pending_delete', 'corrupt'))
      +
      (SELECT COALESCE(SUM(reserved_bytes), 0) FROM session_artifact_reservation
        WHERE session_id = ${sessionID} AND expires_at > ${now})
      + ${bytes} <= ${quotaBytes}
  `)
  const reservation = yield* db
    .select({ id: SessionArtifactReservationTable.id })
    .from(SessionArtifactReservationTable)
    .where(eq(SessionArtifactReservationTable.id, id))
    .get()
    .pipe(Effect.orDie)
  if (!reservation) return yield* Effect.fail(new Error("Session artifact storage quota exceeded."))
  return { id, sessionID, bytes, expiresAt }
})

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

  const reservation = yield* reserve(db, input.sessionID, input.bytes.byteLength)
  return yield* Effect.gen(function* () {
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
  }).pipe(Effect.ensuring(releaseReservation(db, reservation.id)))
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

export const remove = Effect.fn("SessionArtifactStore.remove")(function* (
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
  if (!record) return false

  yield* db
    .update(SessionArtifactTable)
    .set({ retention_state: "pending_delete" })
    .where(
      and(
        eq(SessionArtifactTable.id, artifactID),
        eq(SessionArtifactTable.session_id, sessionID),
        eq(SessionArtifactTable.retention_state, "active"),
      ),
    )
    .pipe(Effect.orDie)

  yield* Effect.tryPromise({
    try: async () => {
      const file = await resolveStoredFile(storageRoot, record.storage_key).catch((error) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
        throw error
      })
      if (file) await unlink(file)
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
  yield* db
    .update(SessionArtifactTable)
    .set({ retention_state: "deleted" })
    .where(
      and(
        eq(SessionArtifactTable.id, artifactID),
        eq(SessionArtifactTable.session_id, sessionID),
        eq(SessionArtifactTable.retention_state, "pending_delete"),
      ),
    )
    .pipe(Effect.orDie)
  return true
})

export const cleanupExpired = Effect.fn("SessionArtifactStore.cleanupExpired")(function* (
  db: DatabaseService,
  storageRoot: string,
  now = Date.now(),
  limit = 100,
) {
  const expired = yield* db
    .select({
      id: SessionArtifactTable.id,
      session_id: SessionArtifactTable.session_id,
    })
    .from(SessionArtifactTable)
    .where(
      and(
        eq(SessionArtifactTable.retention_state, "active"),
        sql`${SessionArtifactTable.retention_until} IS NOT NULL AND ${SessionArtifactTable.retention_until} <= ${now}`,
      ),
    )
    .limit(Math.max(1, Math.min(1000, Math.trunc(limit))))
    .all()
    .pipe(Effect.orDie)
  let deleted = 0
  for (const artifact of expired) {
    if (yield* remove(db, storageRoot, artifact.session_id, artifact.id)) deleted++
  }
  return deleted
})

export const recover = Effect.fn("SessionArtifactStore.recover")(function* (db: DatabaseService, storageRoot: string) {
  const now = Date.now()
  yield* db
    .delete(SessionArtifactReservationTable)
    .where(sql`${SessionArtifactReservationTable.expires_at} <= ${now}`)
    .pipe(Effect.orDie)
  const pending = yield* db
    .select()
    .from(SessionArtifactTable)
    .where(eq(SessionArtifactTable.retention_state, "pending_delete"))
    .all()
    .pipe(Effect.orDie)
  let finalized = 0
  for (const record of pending) {
    yield* Effect.tryPromise({
      try: async () => {
        const file = await resolveStoredFile(storageRoot, record.storage_key).catch((error) => {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
          throw error
        })
        if (file) await unlink(file)
      },
      catch: (error) => (error instanceof Error ? error : new Error(String(error))),
    })
    yield* db
      .update(SessionArtifactTable)
      .set({ retention_state: "deleted" })
      .where(and(eq(SessionArtifactTable.id, record.id), eq(SessionArtifactTable.retention_state, "pending_delete")))
      .pipe(Effect.orDie)
    finalized++
  }

  const known = new Set(
    (yield* db
      .select({ storage_key: SessionArtifactTable.storage_key })
      .from(SessionArtifactTable)
      .all()
      .pipe(Effect.orDie)).map((row) => row.storage_key),
  )
  const recoveredRoot = yield* Effect.tryPromise({
    try: async () => {
      const rootInfo = await lstat(storageRoot).catch((error) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
        throw error
      })
      if (!rootInfo) return { root: undefined, directories: [] }
      if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
        throw new Error("Artifact recovery root must be a real directory.")
      }
      const root = await realpath(storageRoot)
      return { root, directories: await readdir(root, { withFileTypes: true }) }
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
  const directories = recoveredRoot.directories
  let removedOrphans = 0
  for (const directory of directories) {
    if (!directory.isDirectory() || directory.isSymbolicLink() || !/^[a-f0-9]{64}$/.test(directory.name)) continue
    const absolute = path.join(recoveredRoot.root!, directory.name)
    const entries = yield* Effect.tryPromise({
      try: () => readdir(absolute, { withFileTypes: true }),
      catch: (error) => (error instanceof Error ? error : new Error(String(error))),
    })
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue
      const staging = /^\.art_[0-9a-f-]+\.staging$/.test(entry.name)
      const artifact = /^art_[0-9a-f-]+$/.test(entry.name)
      const storageKey = `${directory.name}/${entry.name}`
      if (staging || (artifact && !known.has(storageKey))) {
        yield* Effect.tryPromise({
          try: () => unlink(path.join(absolute, entry.name)),
          catch: (error) => (error instanceof Error ? error : new Error(String(error))),
        })
        removedOrphans++
      }
    }
  }
  return { finalizedPendingDeletes: finalized, removedOrphanFiles: removedOrphans }
})
