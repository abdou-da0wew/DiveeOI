import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiError, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { Authorization } from "../middleware/authorization"
import { InstanceContextMiddleware } from "../middleware/instance-context"
import { WorkspaceRoutingMiddleware, WorkspaceRoutingQuery } from "../middleware/workspace-routing"
import { described } from "./metadata"

const root = "/session/:sessionID/artifact"

export const ArtifactInfo = Schema.Struct({
  id: Schema.String,
  virtualPath: Schema.String,
  mimeType: Schema.String,
  sizeBytes: Schema.Number,
  sha256: Schema.String,
  sourceKind: Schema.String,
  originalName: Schema.optional(Schema.String),
  createdAt: Schema.Number,
  retentionUntil: Schema.optional(Schema.Number),
})

export const ArtifactApi = HttpApi.make("artifact").add(
  HttpApiGroup.make("artifact")
    .add(
      HttpApiEndpoint.get("list", root, {
        params: { sessionID: Schema.String },
        query: WorkspaceRoutingQuery,
        success: described(Schema.Array(ArtifactInfo), "Session artifacts"),
        error: HttpApiError.BadRequest,
      }).annotateMerge(
        OpenApi.annotations({
          identifier: "artifact.list",
          summary: "List Coenx artifacts",
          description:
            "List generated artifacts owned by the session in the URL. Does not expose workspace filesystem paths.",
        }),
      ),
    )
    .add(
      HttpApiEndpoint.post("upload", root, {
        params: { sessionID: Schema.String },
        query: WorkspaceRoutingQuery,
        payload: Schema.Struct({
          virtualPath: Schema.String,
          mimeType: Schema.String,
          originalName: Schema.String,
          sourceKind: Schema.Literals(["attachment", "user_upload"]),
          contentBase64: Schema.String,
        }),
        success: described(ArtifactInfo, "Imported session attachment"),
        error: HttpApiError.BadRequest,
      }).annotateMerge(
        OpenApi.annotations({
          identifier: "artifact.upload",
          summary: "Import a Coenx session attachment",
          description:
            "Import a bounded attachment into the session artifact catalog under /inputs. This API is separate from ordinary filesystem and FileApi uploads.",
        }),
      ),
    )
    .add(
      HttpApiEndpoint.get("read", "/session/:sessionID/artifact/:artifactID", {
        params: { sessionID: Schema.String, artifactID: Schema.String },
        query: WorkspaceRoutingQuery,
        success: described(
          Schema.Struct({
            id: Schema.String,
            mimeType: Schema.String,
            sizeBytes: Schema.Number,
            sha256: Schema.String,
            contentBase64: Schema.String,
          }),
          "Verified artifact content",
        ),
        error: HttpApiError.BadRequest,
      }).annotateMerge(
        OpenApi.annotations({
          identifier: "artifact.read",
          summary: "Read a Coenx artifact",
          description:
            "Read verified generated artifact bytes by opaque artifact ID, scoped to the session in the URL.",
        }),
      ),
    )
    .add(
      HttpApiEndpoint.delete("remove", "/session/:sessionID/artifact/:artifactID", {
        params: { sessionID: Schema.String, artifactID: Schema.String },
        query: WorkspaceRoutingQuery,
        success: described(Schema.Struct({ deleted: Schema.Boolean }), "Artifact deletion result"),
        error: HttpApiError.BadRequest,
      }).annotateMerge(
        OpenApi.annotations({
          identifier: "artifact.delete",
          summary: "Delete a Coenx artifact",
          description: "Delete an artifact by opaque ID, scoped to the session in the URL.",
        }),
      ),
    )
    .annotateMerge(
      OpenApi.annotations({
        title: "artifact",
        description:
          "Session-scoped generated Coenx artifact API. Separate from ordinary path-based FileApi operations.",
      }),
    )
    .middleware(InstanceContextMiddleware)
    .middleware(WorkspaceRoutingMiddleware)
    .middleware(Authorization),
)
