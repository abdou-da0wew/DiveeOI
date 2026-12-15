import { Effect } from "effect"
import type { DatabaseMigration } from "./migration"

export default {
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`workspace\` (
          \`id\` text PRIMARY KEY,
          \`type\` text NOT NULL,
          \`name\` text DEFAULT '' NOT NULL,
          \`branch\` text,
          \`directory\` text,
          \`extra\` text,
          \`project_id\` text NOT NULL,
          \`time_used\` integer NOT NULL,
          CONSTRAINT \`fk_workspace_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`data_migration\` (
          \`name\` text PRIMARY KEY,
          \`time_completed\` integer NOT NULL
        );
      `)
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
      yield* tx.run(`
        CREATE TABLE \`account_state\` (
          \`id\` integer PRIMARY KEY,
          \`active_account_id\` text,
          \`active_org_id\` text,
          CONSTRAINT \`fk_account_state_active_account_id_account_id_fk\` FOREIGN KEY (\`active_account_id\`) REFERENCES \`account\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`account\` (
          \`id\` text PRIMARY KEY,
          \`email\` text NOT NULL,
          \`url\` text NOT NULL,
          \`access_token\` text NOT NULL,
          \`refresh_token\` text NOT NULL,
          \`token_expiry\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`control_account\` (
          \`email\` text NOT NULL,
          \`url\` text NOT NULL,
          \`access_token\` text NOT NULL,
          \`refresh_token\` text NOT NULL,
          \`token_expiry\` integer,
          \`active\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`control_account_pk\` PRIMARY KEY(\`email\`, \`url\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`auth_refresh_token\` (
          \`jti\` text PRIMARY KEY,
          \`user_id\` text NOT NULL,
          \`expires_at\` integer NOT NULL,
          \`created_at\` integer NOT NULL,
          \`revoked_at\` integer,
          CONSTRAINT \`fk_auth_refresh_token_user_id_user_id_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`user\` (
          \`id\` text PRIMARY KEY,
          \`email\` text NOT NULL UNIQUE,
          \`password_hash\` text NOT NULL,
          \`role\` text DEFAULT 'user' NOT NULL,
          \`verified\` integer DEFAULT 0 NOT NULL,
          \`created_at\` integer NOT NULL,
          \`updated_at\` integer NOT NULL,
          \`username\` text DEFAULT '' NOT NULL,
          \`message_count\` integer DEFAULT 0 NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`verification_token\` (
          \`id\` text PRIMARY KEY,
          \`user_id\` text NOT NULL,
          \`token\` text NOT NULL UNIQUE,
          \`type\` text NOT NULL,
          \`expires_at\` integer NOT NULL,
          \`used\` integer DEFAULT 0 NOT NULL,
          CONSTRAINT \`fk_verification_token_user_id_user_id_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`credential\` (
          \`id\` text PRIMARY KEY,
          \`integration_id\` text,
          \`label\` text NOT NULL,
          \`value\` text NOT NULL,
          \`connector_id\` text,
          \`method_id\` text,
          \`active\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`event_sequence\` (
          \`aggregate_id\` text PRIMARY KEY,
          \`seq\` integer NOT NULL,
          \`owner_id\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`event\` (
          \`id\` text PRIMARY KEY,
          \`aggregate_id\` text NOT NULL,
          \`seq\` integer NOT NULL,
          \`type\` text NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_event_aggregate_id_event_sequence_aggregate_id_fk\` FOREIGN KEY (\`aggregate_id\`) REFERENCES \`event_sequence\`(\`aggregate_id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`diveeoi_exam_attempt\` (
          \`id\` text PRIMARY KEY,
          \`exam_id\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`attempt_number\` integer NOT NULL,
          \`difficulty\` integer DEFAULT 3 NOT NULL,
          \`answers_json\` text NOT NULL,
          \`interaction_json\` text,
          \`grade_json\` text NOT NULL,
          \`score\` real DEFAULT 0 NOT NULL,
          \`max_score\` real DEFAULT 0 NOT NULL,
          \`percentage\` real,
          \`needs_review\` integer DEFAULT 0 NOT NULL,
          \`elapsed_ms\` integer DEFAULT 0 NOT NULL,
          \`submitted_at\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_diveeoi_exam_attempt_exam_id_diveeoi_exam_id_fk\` FOREIGN KEY (\`exam_id\`) REFERENCES \`diveeoi_exam\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_diveeoi_exam_attempt_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`diveeoi_exam\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`title\` text NOT NULL,
          \`spec_json\` text NOT NULL,
          \`secret_ciphertext\` text NOT NULL,
          \`secret_iv\` text NOT NULL,
          \`secret_auth_tag\` text NOT NULL,
          \`grading_json\` text NOT NULL,
          \`adaptive_difficulty\` integer DEFAULT 3 NOT NULL,
          \`attempts_allowed\` integer DEFAULT 1 NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_diveeoi_exam_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`permission\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`action\` text NOT NULL,
          \`resource\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_permission_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`preference\` (
          \`scope\` text NOT NULL,
          \`name\` text NOT NULL,
          \`value\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`preference_pk\` PRIMARY KEY(\`scope\`, \`name\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`project_directory\` (
          \`project_id\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`type\` text,
          \`strategy\` text,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`project_directory_pk\` PRIMARY KEY(\`project_id\`, \`directory\`),
          CONSTRAINT \`fk_project_directory_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`project\` (
          \`id\` text PRIMARY KEY,
          \`worktree\` text NOT NULL,
          \`vcs\` text,
          \`name\` text,
          \`icon_url\` text,
          \`icon_url_override\` text,
          \`icon_color\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`time_initialized\` integer,
          \`sandboxes\` text NOT NULL,
          \`commands\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`agent_task_call\` (
          \`task_id\` text NOT NULL,
          \`seq\` integer NOT NULL,
          \`tool\` text NOT NULL,
          \`args_hash\` text NOT NULL,
          \`status\` text NOT NULL,
          \`result_ref\` text,
          \`started_at\` integer,
          \`committed_at\` integer,
          CONSTRAINT \`agent_task_call_pk\` PRIMARY KEY(\`task_id\`, \`seq\`),
          CONSTRAINT \`fk_agent_task_call_task_id_agent_task_id_fk\` FOREIGN KEY (\`task_id\`) REFERENCES \`agent_task\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`agent_task_event\` (
          \`id\` integer PRIMARY KEY AUTOINCREMENT,
          \`task_id\` text NOT NULL,
          \`trigger\` text NOT NULL,
          \`action\` text NOT NULL,
          \`payload\` text,
          \`status\` text,
          \`result\` text,
          \`fired_at\` integer NOT NULL,
          CONSTRAINT \`fk_agent_task_event_task_id_agent_task_id_fk\` FOREIGN KEY (\`task_id\`) REFERENCES \`agent_task\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`agent_task\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL UNIQUE,
          \`parent_session_id\` text,
          \`prompt\` text NOT NULL,
          \`provider_id\` text,
          \`model_id\` text,
          \`status\` text DEFAULT 'queued' NOT NULL,
          \`auto_run\` integer DEFAULT 0 NOT NULL,
          \`subagent_types\` text,
          \`event_hooks\` text,
          \`last_heartbeat\` integer,
          \`checkpoint_anchor_id\` text,
          \`worktree\` text,
          \`error\` text,
          \`agent\` text DEFAULT 'build' NOT NULL,
          \`directory\` text,
          \`source\` text DEFAULT 'user' NOT NULL,
          \`creator_agent\` text,
          \`big_prompt\` text,
          \`small_prompt\` text,
          \`small_provider_id\` text,
          \`small_model_id\` text,
          \`schedule\` text,
          \`next_run_at\` integer,
          \`last_run_at\` integer,
          \`run_count\` integer DEFAULT 0 NOT NULL,
          \`auto_generate\` integer DEFAULT 0 NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_agent_task_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`message\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_message_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`part\` (
          \`id\` text PRIMARY KEY,
          \`message_id\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_part_message_id_message_id_fk\` FOREIGN KEY (\`message_id\`) REFERENCES \`message\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`reminder\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`text\` text NOT NULL,
          \`created_by\` text DEFAULT 'agent' NOT NULL,
          \`priority\` text DEFAULT 'medium' NOT NULL,
          \`tags\` text,
          \`done\` integer DEFAULT 0 NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_reminder_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_anchor_ref\` (
          \`anchor_id\` text NOT NULL,
          \`ref\` text NOT NULL,
          \`section\` text NOT NULL,
          \`label\` text NOT NULL,
          \`ordinal\` integer NOT NULL,
          CONSTRAINT \`fk_session_anchor_ref_anchor_id_session_anchor_id_fk\` FOREIGN KEY (\`anchor_id\`) REFERENCES \`session_anchor\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_anchor\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`epoch\` integer NOT NULL,
          \`root_ref\` text NOT NULL,
          \`tree_json\` text NOT NULL,
          \`token_estimate\` integer,
          \`degraded\` integer DEFAULT 0 NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_session_anchor_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_context_epoch\` (
          \`session_id\` text PRIMARY KEY,
          \`baseline\` text NOT NULL,
          \`agent\` text DEFAULT 'build' NOT NULL,
          \`snapshot\` text NOT NULL,
          \`baseline_seq\` integer NOT NULL,
          \`replacement_seq\` integer,
          \`revision\` integer DEFAULT 0 NOT NULL,
          CONSTRAINT \`fk_session_context_epoch_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_input\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`prompt\` text NOT NULL,
          \`delivery\` text NOT NULL,
          \`admitted_seq\` integer NOT NULL,
          \`promoted_seq\` integer,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`fk_session_input_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_message\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`type\` text NOT NULL,
          \`seq\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_session_message_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`workspace_id\` text,
          \`parent_id\` text,
          \`slug\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`path\` text,
          \`title\` text NOT NULL,
          \`version\` text NOT NULL,
          \`share_url\` text,
          \`summary_additions\` integer,
          \`summary_deletions\` integer,
          \`summary_files\` integer,
          \`summary_diffs\` text,
          \`metadata\` text,
          \`cost\` real DEFAULT 0 NOT NULL,
          \`tokens_input\` integer DEFAULT 0 NOT NULL,
          \`tokens_output\` integer DEFAULT 0 NOT NULL,
          \`tokens_reasoning\` integer DEFAULT 0 NOT NULL,
          \`tokens_cache_read\` integer DEFAULT 0 NOT NULL,
          \`tokens_cache_write\` integer DEFAULT 0 NOT NULL,
          \`revert\` text,
          \`permission\` text,
          \`agent\` text,
          \`model\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`time_compacting\` integer,
          \`time_archived\` integer,
          CONSTRAINT \`fk_session_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`todo\` (
          \`session_id\` text NOT NULL,
          \`content\` text NOT NULL,
          \`status\` text NOT NULL,
          \`priority\` text NOT NULL,
          \`position\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`todo_pk\` PRIMARY KEY(\`session_id\`, \`position\`),
          CONSTRAINT \`fk_todo_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_share\` (
          \`session_id\` text PRIMARY KEY,
          \`id\` text NOT NULL,
          \`secret\` text NOT NULL,
          \`url\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_session_share_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`CREATE INDEX \`session_artifact_reservation_session_expiry_idx\` ON \`session_artifact_reservation\` (\`session_id\`,\`expires_at\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`session_artifact_active_path_idx\` ON \`session_artifact\` (\`session_id\`,\`virtual_path\`) WHERE "session_artifact"."retention_state" = 'active';`)
      yield* tx.run(`CREATE INDEX \`session_artifact_session_retention_created_idx\` ON \`session_artifact\` (\`session_id\`,\`retention_state\`,\`created_at\`);`)
      yield* tx.run(`CREATE INDEX \`session_artifact_session_sha256_idx\` ON \`session_artifact\` (\`session_id\`,\`sha256\`);`)
      yield* tx.run(`CREATE INDEX \`auth_refresh_user_idx\` ON \`auth_refresh_token\` (\`user_id\`,\`revoked_at\`);`)
      yield* tx.run(`CREATE INDEX \`auth_refresh_expiry_idx\` ON \`auth_refresh_token\` (\`expires_at\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`event_aggregate_seq_idx\` ON \`event\` (\`aggregate_id\`,\`seq\`);`)
      yield* tx.run(`CREATE INDEX \`event_aggregate_type_seq_idx\` ON \`event\` (\`aggregate_id\`,\`type\`,\`seq\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`diveeoi_exam_attempt_number_idx\` ON \`diveeoi_exam_attempt\` (\`exam_id\`,\`attempt_number\`);`)
      yield* tx.run(`CREATE INDEX \`diveeoi_exam_attempt_session_idx\` ON \`diveeoi_exam_attempt\` (\`session_id\`,\`submitted_at\`);`)
      yield* tx.run(`CREATE INDEX \`diveeoi_exam_session_idx\` ON \`diveeoi_exam\` (\`session_id\`,\`time_created\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`permission_project_action_resource_idx\` ON \`permission\` (\`project_id\`,\`action\`,\`resource\`);`)
      yield* tx.run(`CREATE INDEX \`agent_task_event_task_idx\` ON \`agent_task_event\` (\`task_id\`,\`fired_at\`);`)
      yield* tx.run(`CREATE INDEX \`agent_task_status_idx\` ON \`agent_task\` (\`status\`,\`auto_run\`);`)
      yield* tx.run(`CREATE INDEX \`message_session_time_created_id_idx\` ON \`message\` (\`session_id\`,\`time_created\`,\`id\`);`)
      yield* tx.run(`CREATE INDEX \`part_message_id_id_idx\` ON \`part\` (\`message_id\`,\`id\`);`)
      yield* tx.run(`CREATE INDEX \`part_session_idx\` ON \`part\` (\`session_id\`);`)
      yield* tx.run(`CREATE INDEX \`reminder_session_idx\` ON \`reminder\` (\`session_id\`);`)
      yield* tx.run(`CREATE INDEX \`reminder_done_idx\` ON \`reminder\` (\`done\`);`)
      yield* tx.run(`CREATE INDEX \`session_anchor_ref_anchor_idx\` ON \`session_anchor_ref\` (\`anchor_id\`);`)
      yield* tx.run(`CREATE INDEX \`session_anchor_session_idx\` ON \`session_anchor\` (\`session_id\`,\`epoch\`);`)
      yield* tx.run(`CREATE INDEX \`session_input_session_pending_delivery_seq_idx\` ON \`session_input\` (\`session_id\`,\`promoted_seq\`,\`delivery\`,\`admitted_seq\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`session_input_session_admitted_seq_idx\` ON \`session_input\` (\`session_id\`,\`admitted_seq\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`session_input_session_promoted_seq_idx\` ON \`session_input\` (\`session_id\`,\`promoted_seq\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`session_message_session_seq_idx\` ON \`session_message\` (\`session_id\`,\`seq\`);`)
      yield* tx.run(`CREATE INDEX \`session_message_session_type_seq_idx\` ON \`session_message\` (\`session_id\`,\`type\`,\`seq\`);`)
      yield* tx.run(`CREATE INDEX \`session_message_session_time_created_id_idx\` ON \`session_message\` (\`session_id\`,\`time_created\`,\`id\`);`)
      yield* tx.run(`CREATE INDEX \`session_message_time_created_idx\` ON \`session_message\` (\`time_created\`);`)
      yield* tx.run(`CREATE INDEX \`session_project_idx\` ON \`session\` (\`project_id\`);`)
      yield* tx.run(`CREATE INDEX \`session_workspace_idx\` ON \`session\` (\`workspace_id\`);`)
      yield* tx.run(`CREATE INDEX \`session_parent_idx\` ON \`session\` (\`parent_id\`);`)
      yield* tx.run(`CREATE INDEX \`todo_session_idx\` ON \`todo\` (\`session_id\`);`)
    })
  },
} satisfies Omit<DatabaseMigration.Migration, "id">
