import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261212123145_session_artifact_quota_reservations",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`session_artifact_reservation\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`reserved_bytes\` integer NOT NULL,
          \`created_at\` integer NOT NULL,
          \`expires_at\` integer NOT NULL,
          CONSTRAINT \`fk_session_artifact_reservation_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT "session_artifact_reservation_bytes_check" CHECK("reserved_bytes" > 0)
        );
      `)
      yield* tx.run(
        `CREATE INDEX \`session_artifact_reservation_session_expiry_idx\` ON \`session_artifact_reservation\` (\`session_id\`,\`expires_at\`);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
