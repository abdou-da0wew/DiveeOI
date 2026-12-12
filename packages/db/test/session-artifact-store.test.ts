import { describe, expect, test } from "bun:test"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { EffectDrizzleSqlite } from "@diveeoi/effect-drizzle-sqlite"
import { eq, sql } from "drizzle-orm"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import type { SqlClient as SqlClientService } from "effect/unstable/sql/SqlClient"
import { DatabaseMigration } from "@diveeoi/db/database/migration"
import type { Database } from "@diveeoi/db/database/database"
import { SessionArtifactTable } from "@diveeoi/db/session/artifact.sql"
import { create, list, normalizeVirtualPath, read } from "@diveeoi/db/session/artifact-store"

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

  test("rejects virtual path traversal and non-session namespaces", () => {
    expect(normalizeVirtualPath("/artifacts/scene.coenx4")).toBe("/artifacts/scene.coenx4")
    expect(normalizeVirtualPath("/inputs/reference.mp4")).toBe("/inputs/reference.mp4")
    expect(() => normalizeVirtualPath("/artifacts/../outside.mp4")).toThrow("invalid path segment")
    expect(() => normalizeVirtualPath("/workspace/source.ts")).toThrow("inside /inputs or /artifacts")
    expect(() => normalizeVirtualPath("/artifacts\\\\outside.mp4")).toThrow("inside /inputs or /artifacts")
  })
})
