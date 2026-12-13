import { Database } from "@diveeoi/db/database/database"
import { Global } from "@diveeoi/db/global"
import { create, list, normalizeVirtualPath, read, remove } from "@diveeoi/db/session/artifact-store"
import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/unstable/httpapi"
import { ArtifactApi } from "../groups/artifact"

const MAX_ATTACHMENT_BYTES = 64 * 1024 * 1024
const MAX_ATTACHMENT_BASE64_LENGTH = Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4

export function makeArtifactHandlers(db: Database.Interface["db"], storageRoot: string) {
  return {
    upload: Effect.fn("ArtifactHttpApi.upload")(function* (
      sessionID: string,
      payload: {
        virtualPath: string
        mimeType: string
        originalName: string
        sourceKind: "attachment" | "user_upload"
        contentBase64: string
      },
    ) {
      const virtualPath = yield* Effect.try({
        try: () => {
          const normalized = normalizeVirtualPath(payload.virtualPath)
          if (!normalized.startsWith("/inputs/")) {
            throw new Error("Session uploads must be stored under /inputs.")
          }
          return normalized
        },
        catch: () => new HttpApiError.BadRequest({}),
      })
      if (
        !sessionID.trim() ||
        !payload.mimeType.trim() ||
        payload.mimeType.length > 255 ||
        !payload.originalName.trim() ||
        payload.originalName.length > 255 ||
        /[\\/\0-\x1f\x7f]/.test(payload.originalName) ||
        payload.contentBase64.length > MAX_ATTACHMENT_BASE64_LENGTH ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload.contentBase64)
      ) {
        return yield* Effect.fail(new HttpApiError.BadRequest({}))
      }
      const bytes = Buffer.from(payload.contentBase64, "base64")
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_ATTACHMENT_BYTES || bytes.toString("base64") !== payload.contentBase64) {
        return yield* Effect.fail(new HttpApiError.BadRequest({}))
      }
      const record = yield* create(db, storageRoot, {
        sessionID,
        virtualPath,
        bytes: new Uint8Array(bytes),
        mimeType: payload.mimeType,
        sourceKind: payload.sourceKind,
        sourceTool: "artifact-api-upload",
        originalName: payload.originalName,
      }).pipe(Effect.mapError(() => new HttpApiError.BadRequest({})))
      return {
        id: record.id,
        virtualPath: record.virtual_path,
        mimeType: record.mime_type,
        sizeBytes: record.size_bytes,
        sha256: record.sha256,
        sourceKind: record.source_kind,
        ...(record.original_name ? { originalName: record.original_name } : {}),
        createdAt: record.created_at,
        ...(record.retention_until === null ? {} : { retentionUntil: record.retention_until }),
      }
    }),
    list: Effect.fn("ArtifactHttpApi.list")(function* (sessionID: string) {
      const records = yield* list(db, sessionID)
      return records.map((record) => ({
        id: record.id,
        virtualPath: record.virtual_path,
        mimeType: record.mime_type,
        sizeBytes: record.size_bytes,
        sha256: record.sha256,
        sourceKind: record.source_kind,
        ...(record.original_name ? { originalName: record.original_name } : {}),
        createdAt: record.created_at,
        ...(record.retention_until === null ? {} : { retentionUntil: record.retention_until }),
      }))
    }),
    read: Effect.fn("ArtifactHttpApi.read")(function* (sessionID: string, artifactID: string) {
      const artifact = yield* read(db, storageRoot, sessionID, artifactID).pipe(
        Effect.mapError(() => new HttpApiError.BadRequest({})),
      )
      return {
        id: artifact.record.id,
        mimeType: artifact.record.mime_type,
        sizeBytes: artifact.record.size_bytes,
        sha256: artifact.record.sha256,
        contentBase64: Buffer.from(artifact.bytes).toString("base64"),
      }
    }),
    remove: Effect.fn("ArtifactHttpApi.delete")(function* (sessionID: string, artifactID: string) {
      return {
        deleted: yield* remove(db, storageRoot, sessionID, artifactID).pipe(
          Effect.mapError(() => new HttpApiError.BadRequest({})),
        ),
      }
    }),
  }
}

export const artifactHandlers = HttpApiBuilder.group(ArtifactApi, "artifact", (handlers) =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    const api = makeArtifactHandlers(db, Global.Path.data + "/session-artifacts")
    return handlers
      .handle("upload", (ctx: {
        params: { sessionID: string }
        payload: {
          virtualPath: string
          mimeType: string
          originalName: string
          sourceKind: "attachment" | "user_upload"
          contentBase64: string
        }
      }) => api.upload(ctx.params.sessionID, ctx.payload))
      .handle("list", (ctx: { params: { sessionID: string } }) => api.list(ctx.params.sessionID))
      .handle("read", (ctx: { params: { sessionID: string; artifactID: string } }) =>
        api.read(ctx.params.sessionID, ctx.params.artifactID),
      )
      .handle("remove", (ctx: { params: { sessionID: string; artifactID: string } }) =>
        api.remove(ctx.params.sessionID, ctx.params.artifactID),
      )
  }),
)
