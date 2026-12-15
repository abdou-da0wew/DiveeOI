import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261212120803_session_artifact_catalog",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`session_artifact\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`virtual_path\` text NOT NULL,
          \`storage_key\` text NOT NULL UNIQUE,
          \`sha256\` text NOT NULL,
          \`mime_type\` text NOT NULL,
          \`size_bytes\` integer NOT NULL,
          \`source_kind\` text NOT NULL,
          \`source_tool\` text,
          \`source_artifact_id\` text,
          \`original_name\` text,
          \`retention_state\` text DEFAULT 'active' NOT NULL,
          \`created_at\` integer NOT NULL,
          \`finalized_at\` integer,
          \`retention_until\` integer,
          \`metadata\` text DEFAULT '{}' NOT NULL,
          CONSTRAINT \`fk_session_artifact_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_session_artifact_source_artifact_id_session_artifact_id_fk\` FOREIGN KEY (\`source_artifact_id\`) REFERENCES \`session_artifact\`(\`id\`) ON DELETE SET NULL,
          CONSTRAINT "session_artifact_size_check" CHECK("size_bytes" >= 0),
          CONSTRAINT "session_artifact_sha256_check" CHECK(length("sha256") = 64),
          CONSTRAINT "session_artifact_virtual_path_check" CHECK(substr("virtual_path", 1, 1) = '/')
        );
      `)
      yield* tx.run(`CREATE UNIQUE INDEX \`session_artifact_active_path_idx\` ON \`session_artifact\` (\`session_id\`,\`virtual_path\`) WHERE "session_artifact"."retention_state" = 'active';`)
      yield* tx.run(`CREATE INDEX \`session_artifact_session_retention_created_idx\` ON \`session_artifact\` (\`session_id\`,\`retention_state\`,\`created_at\`);`)
      yield* tx.run(`CREATE INDEX \`session_artifact_session_sha256_idx\` ON \`session_artifact\` (\`session_id\`,\`sha256\`);`)
    })
  },
} satisfies DatabaseMigration.Migration
