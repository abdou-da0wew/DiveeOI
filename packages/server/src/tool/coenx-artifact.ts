import type { Database } from "@diveeoi/db/database/database"
import {
  MAX_ARTIFACT_BYTES,
  create as createSessionArtifact,
  list as listSessionArtifacts,
  remove as removeSessionArtifact,
} from "@diveeoi/db/session/artifact-store"
import { Effect } from "effect"
import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { lookup } from "mime-types"

export interface RegisterCoenxArtifactInput {
  readonly sessionID: string
  readonly outputPath: string
  readonly virtualPath: string
  readonly sourceTool: "coenx_video_pack" | "coenx_video_lesson" | "coenx_video_export" | "coenx_video_make_audio"
  readonly originalName: string
  readonly retentionUntil?: number
  readonly metadata?: Record<string, unknown>
}

export const registerCoenxArtifact = Effect.fn("CoenxArtifact.register")(function* (
  db: Database.Interface["db"],
  storageRoot: string,
  input: RegisterCoenxArtifactInput,
) {
  const bytes = yield* Effect.tryPromise({
    try: async () => {
      if (!path.isAbsolute(input.outputPath)) throw new Error("Generated Coenx artifact path must be absolute.")
      const handle = await fs.open(input.outputPath, constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const info = await handle.stat()
        if (!info.isFile() || info.size > MAX_ARTIFACT_BYTES) {
          throw new Error(`Generated Coenx artifact must be a regular file no larger than ${MAX_ARTIFACT_BYTES} bytes.`)
        }
        return await handle.readFile()
      } finally {
        await handle.close()
      }
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
  const existing = yield* listSessionArtifacts(db, input.sessionID)
  for (const artifact of existing) {
    if (artifact.virtual_path === input.virtualPath) {
      yield* removeSessionArtifact(db, storageRoot, input.sessionID, artifact.id)
    }
  }
  return yield* createSessionArtifact(db, storageRoot, {
    sessionID: input.sessionID,
    virtualPath: input.virtualPath,
    bytes: new Uint8Array(bytes),
    mimeType:
      path.extname(input.outputPath).toLowerCase() === ".coenx4"
        ? "application/vnd.coenx.container"
        : lookup(input.outputPath) || "application/octet-stream",
    sourceKind: "tool_output",
    sourceTool: input.sourceTool,
    originalName: input.originalName,
    retentionUntil: input.retentionUntil ?? Date.now() + 7 * 24 * 60 * 60 * 1000,
    metadata: {
      ...input.metadata,
      outputPath: path.basename(input.outputPath),
    },
  })
})
