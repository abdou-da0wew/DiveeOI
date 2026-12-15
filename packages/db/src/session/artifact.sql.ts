import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core"
import { SessionTable } from "./sql"
import type { SessionArtifact } from "./artifact"

export const SessionArtifactReservationTable = sqliteTable(
  "session_artifact_reservation",
  {
    id: text().primaryKey(),
    session_id: text()
      .notNull()
      .references(() => SessionTable.id, { onDelete: "cascade" }),
    reserved_bytes: integer().notNull(),
    created_at: integer().notNull(),
    expires_at: integer().notNull(),
  },
  (table) => [
    check("session_artifact_reservation_bytes_check", sql`${table.reserved_bytes} > 0`),
    index("session_artifact_reservation_session_expiry_idx").on(table.session_id, table.expires_at),
  ],
)

export const SessionArtifactTable = sqliteTable(
  "session_artifact",
  {
    id: text().primaryKey(),
    session_id: text()
      .notNull()
      .references(() => SessionTable.id, { onDelete: "cascade" }),
    virtual_path: text().notNull(),
    storage_key: text().notNull().unique(),
    sha256: text().notNull(),
    mime_type: text().notNull(),
    size_bytes: integer().notNull(),
    source_kind: text().$type<SessionArtifact.SourceKind>().notNull(),
    source_tool: text(),
    source_artifact_id: text().references((): AnySQLiteColumn => SessionArtifactTable.id, { onDelete: "set null" }),
    original_name: text(),
    retention_state: text().$type<SessionArtifact.RetentionState>().notNull().default("active"),
    created_at: integer().notNull(),
    finalized_at: integer(),
    retention_until: integer(),
    metadata: text({ mode: "json" }).$type<SessionArtifact.Metadata>().notNull().default({}),
  },
  (table) => [
    check("session_artifact_size_check", sql`${table.size_bytes} >= 0`),
    check("session_artifact_sha256_check", sql`length(${table.sha256}) = 64`),
    check("session_artifact_virtual_path_check", sql`substr(${table.virtual_path}, 1, 1) = '/'`),
    uniqueIndex("session_artifact_active_path_idx")
      .on(table.session_id, table.virtual_path)
      .where(sql`${table.retention_state} = 'active'`),
    index("session_artifact_session_retention_created_idx").on(
      table.session_id,
      table.retention_state,
      table.created_at,
    ),
    index("session_artifact_session_sha256_idx").on(table.session_id, table.sha256),
  ],
)
