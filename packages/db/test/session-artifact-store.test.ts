import { describe, expect, test } from "bun:test"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { EffectDrizzleSqlite } from "@diveeoi/effect-drizzle-sqlite"
import { eq, sql } from "drizzle-orm"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import type { SqlClient as SqlClientService } from "effect/unstable/sql/SqlClient"
import { DatabaseMigration } from "@diveeoi/db/database/migration"
import type { Database } from "@diveeoi/db/database/database"
import { SessionArtifactReservationTable, SessionArtifactTable } from "@diveeoi/db/session/artifact.sql"
import {
  cleanupExpired,
  create,
  list,
  normalizeVirtualPath,
  read,
  recover,
  releaseReservation,
  remove,
  reserve,
} from "@diveeoi/db/session/artifact-store"

const run = <A, E>(effect: Effect.Effect<A, E, SqlClientService>) =>
  Effect.runPromise(
    effect.pipe(Effect.provide(SqliteClient.layer({ filename: ":memory:", disableWAL: true })), Effect.scoped),
  )

const makeDb = EffectDrizzleSqlite.makeWithDefaults()

const seedSession = (db: Database.Interface["db"]) =>
  Effect.gen(function* () {
    yield* db.run(sql`
      INSERT INTO project (id, worktree, time_created, time_updated, sandboxes)
      VALUES ('prj_artifact_test', '/tmp', 1, 1, '[]')
    `)
    yield* db.run(sql`
      INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated)
      VALUES ('ses_artifact_test', 'prj_artifact_test', 'artifact-test', '/tmp', 'Artifact test', 'test', 1, 1)
    `)
  })

describe("Session artifact storage", () => {
  test("creates immutable session-owned bytes and verifies their hash on read", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-artifact-store-"))
    const storageRoot = path.join(root, "store")
    try {
      await run(
        Effect.gen(function* () {
          const db = yield* makeDb
          yield* DatabaseMigration.apply(db)
          yield* seedSession(db)
          const bytes = new TextEncoder().encode("coenx artifact payload")
          const record = yield* create(db, storageRoot, {
            sessionID: "ses_artifact_test",
            virtualPath: "/artifacts/output.coenx4",
            bytes,
            mimeType: "application/vnd.coenx.container",
            sourceKind: "tool_output",
            sourceTool: "coenx_video_pack",
            originalName: "output.coenx4",
          })

          expect(record.id.startsWith("art_")).toBe(true)
          expect(record.size_bytes).toBe(bytes.byteLength)
          expect(record.sha256).toBe(createHash("sha256").update(bytes).digest("hex"))
          expect(record.storage_key).not.toContain("ses_artifact_test")
          expect((yield* list(db, "ses_artifact_test")).map((item) => item.id)).toEqual([record.id])

          const stored = yield* read(db, storageRoot, "ses_artifact_test", record.id)
          expect(stored.bytes).toEqual(bytes)
          expect(stored.record.sha256).toBe(record.sha256)

          const foreignSession = yield* read(db, storageRoot, "ses_other", record.id).pipe(Effect.exit)
          expect(foreignSession._tag).toBe("Failure")

          const file = path.join(storageRoot, record.storage_key)
          yield* Effect.tryPromise({
            try: () => writeFile(file, "tampered bytes"),
            catch: (error) => (error instanceof Error ? error : new Error(String(error))),
          })
          const tampered = yield* read(db, storageRoot, "ses_artifact_test", record.id).pipe(Effect.exit)
          expect(tampered._tag).toBe("Failure")
          const state = yield* db
            .select({ retention_state: SessionArtifactTable.retention_state })
            .from(SessionArtifactTable)
            .where(eq(SessionArtifactTable.id, record.id))
            .get()
          expect(state?.retention_state).toBe("corrupt")
        }),
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("reserves per-session quota atomically and releases abandoned reservations", async () => {
    await run(
      Effect.gen(function* () {
        const db = yield* makeDb
        yield* DatabaseMigration.apply(db)
        yield* seedSession(db)
        const first = yield* reserve(db, "ses_artifact_test", 700, { now: 100, quotaBytes: 1_000 })
        const denied = yield* reserve(db, "ses_artifact_test", 400, { now: 101, quotaBytes: 1_000 }).pipe(Effect.exit)
        expect(denied._tag).toBe("Failure")
        yield* db.run(sql`
          INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated)
          VALUES ('ses_other', 'prj_artifact_test', 'other', '/tmp', 'Other', 'test', 1, 1)
        `)
        const secondSession = yield* reserve(db, "ses_other", 400, { now: 101, quotaBytes: 1_000 })
        expect(secondSession.bytes).toBe(400)
        yield* releaseReservation(db, secondSession.id)
        yield* releaseReservation(db, first.id)
        const afterRelease = yield* reserve(db, "ses_artifact_test", 400, { now: 102, quotaBytes: 1_000 })
        expect(afterRelease.bytes).toBe(400)
        const reservations = yield* db
          .select()
          .from(SessionArtifactReservationTable)
          .where(eq(SessionArtifactReservationTable.session_id, "ses_artifact_test"))
        expect(reservations).toHaveLength(1)
        yield* releaseReservation(db, afterRelease.id)
      }),
    )
  })

  test("serializes concurrent quota reservations so they cannot oversubscribe a session", async () => {
    await run(
      Effect.gen(function* () {
        const db = yield* makeDb
        yield* DatabaseMigration.apply(db)
        yield* seedSession(db)
        const results = yield* Effect.promise(() =>
          Promise.all([
            Effect.runPromise(reserve(db, "ses_artifact_test", 600, { now: 100, quotaBytes: 1_000 }).pipe(Effect.exit)),
            Effect.runPromise(reserve(db, "ses_artifact_test", 600, { now: 100, quotaBytes: 1_000 }).pipe(Effect.exit)),
          ]),
        )
        expect(results.filter((result) => result._tag === "Success")).toHaveLength(1)
        expect(results.filter((result) => result._tag === "Failure")).toHaveLength(1)
        const reservations = yield* db
          .select()
          .from(SessionArtifactReservationTable)
          .where(eq(SessionArtifactReservationTable.session_id, "ses_artifact_test"))
        expect(reservations.reduce((total, row) => total + row.reserved_bytes, 0)).toBe(600)
      }),
    )
  })

  test("deletes by session-scoped ID, cleans expired records, and recovers interrupted deletes", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-artifact-recovery-"))
    const storageRoot = path.join(root, "store")
    try {
      await run(
        Effect.gen(function* () {
          const db = yield* makeDb
          yield* DatabaseMigration.apply(db)
          yield* seedSession(db)
          const makeArtifact = (name: string, retentionUntil?: number) =>
            create(db, storageRoot, {
              sessionID: "ses_artifact_test",
              virtualPath: `/artifacts/${name}.bin`,
              bytes: new TextEncoder().encode(name),
              mimeType: "application/octet-stream",
              sourceKind: "tool_output",
              retentionUntil,
            })
          const manuallyDeleted = yield* makeArtifact("manual")
          expect(yield* remove(db, storageRoot, "ses_other", manuallyDeleted.id)).toBe(false)
          expect(yield* remove(db, storageRoot, "ses_artifact_test", manuallyDeleted.id)).toBe(true)
          expect((yield* list(db, "ses_artifact_test")).some((item) => item.id === manuallyDeleted.id)).toBe(false)

          const expired = yield* makeArtifact("expired", 10)
          expect(yield* cleanupExpired(db, storageRoot, 11)).toBe(1)
          const expiredState = yield* db
            .select({ state: SessionArtifactTable.retention_state })
            .from(SessionArtifactTable)
            .where(eq(SessionArtifactTable.id, expired.id))
            .get()
          expect(expiredState?.state).toBe("deleted")

          const interrupted = yield* makeArtifact("interrupted")
          yield* db
            .update(SessionArtifactTable)
            .set({ retention_state: "pending_delete" })
            .where(eq(SessionArtifactTable.id, interrupted.id))
          const stagingDirectory = path.dirname(path.join(storageRoot, interrupted.storage_key))
          yield* Effect.tryPromise({
            try: async () => {
              await mkdir(stagingDirectory, { recursive: true })
              await writeFile(
                path.join(stagingDirectory, ".art_00000000-0000-0000-0000-000000000000.staging"),
                "partial",
              )
            },
            catch: (error) => (error instanceof Error ? error : new Error(String(error))),
          })
          const recovered = yield* recover(db, storageRoot)
          expect(recovered.finalizedPendingDeletes).toBe(1)
          expect(recovered.removedOrphanFiles).toBe(1)
          const recoveredState = yield* db
            .select({ state: SessionArtifactTable.retention_state })
            .from(SessionArtifactTable)
            .where(eq(SessionArtifactTable.id, interrupted.id))
            .get()
          expect(recoveredState?.state).toBe("deleted")
        }),
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects virtual path traversal and non-session namespaces", () => {
    expect(normalizeVirtualPath("/artifacts/scene.coenx4")).toBe("/artifacts/scene.coenx4")
    expect(normalizeVirtualPath("/inputs/reference.mp4")).toBe("/inputs/reference.mp4")
    expect(() => normalizeVirtualPath("/artifacts/../outside.mp4")).toThrow("invalid path segment")
    expect(() => normalizeVirtualPath("/workspace/source.ts")).toThrow("inside /inputs or /artifacts")
    expect(() => normalizeVirtualPath("/artifacts\\\\outside.mp4")).toThrow("inside /inputs or /artifacts")
  })
})
