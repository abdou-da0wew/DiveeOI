export namespace SessionArtifact {
  export type SourceKind = "attachment" | "tool_output" | "user_upload" | "derived"
  export type RetentionState = "active" | "pending_delete" | "deleted" | "corrupt"
  export type Metadata = Record<string, unknown>
}
