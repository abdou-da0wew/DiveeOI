import { describe, expect, test } from "bun:test"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { EffectDrizzleSqlite } from "@diveeoi/effect-drizzle-sqlite"
import { sql } from "drizzle-orm"
import { Effect } from "effect"
import type { SqlClient as SqlClientService } from "effect/unstable/sql/SqlClient"
import { DatabaseMigration } from "@diveeoi/db/database/migration"

const run = <A, E>(effect: Effect.Effect<A, E, SqlClientService>) =>
  Effect.runPromise(
    effect.pipe(Effect.provide(SqliteClient.layer({ filename: ":memory:", disableWAL: true })), Effect.scoped),
  )

const makeDb = EffectDrizzleSqlite.makeWithDefaults()

describe("Session artifact catalog schema", () => {
  test("creates the session-owned artifact catalog on a fresh database", async () => {
    await run(
      Effect.gen(function* () {
        const db = yield* makeDb
        yield* DatabaseMigration.apply(db)

        const table = yield* db.get<{ name: string }>(
          sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'session_artifact'`,
        )
        expect(table).toEqual({ name: "session_artifact" })

        const columns = yield* db.all<{ name: string }>(sql`PRAGMA table_info('session_artifact')`)
        expect(columns.map((column) => column.name)).toEqual([
          "id",
          "session_id",
          "virtual_path",
          "storage_key",
          "sha256",
          "mime_type",
          "size_bytes",
          "source_kind",
          "source_tool",
          "source_artifact_id",
          "original_name",
          "retention_state",
          "created_at",
          "finalized_at",
          "retention_until",
          "metadata",
        ])

        const indexes = yield* db.all<{ name: string; unique: number; partial: number }>(
          sql`PRAGMA index_list('session_artifact')`,
        )
        expect(indexes.map((index) => index.name)).toContain("session_artifact_active_path_idx")
        expect(indexes.map((index) => index.name)).toContain("session_artifact_session_retention_created_idx")
        expect(indexes.map((index) => index.name)).toContain("session_artifact_session_sha256_idx")
        expect(indexes.find((index) => index.name === "session_artifact_active_path_idx")).toMatchObject({
          unique: 1,
          partial: 1,
        })

        const foreignKeys = yield* db.all<{ table: string; from: string; to: string; on_delete: string }>(
          sql`PRAGMA foreign_key_list('session_artifact')`,
        )
        expect(foreignKeys).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ table: "session", from: "session_id", to: "id", on_delete: "CASCADE" }),
            expect.objectContaining({
              table: "session_artifact",
              from: "source_artifact_id",
              to: "id",
              on_delete: "SET NULL",
            }),
          ]),
        )
      }),
    )
  })
})
