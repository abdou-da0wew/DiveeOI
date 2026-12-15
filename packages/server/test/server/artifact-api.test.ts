import { randomUUID } from "node:crypto"
import { mkdtemp, readFile, rm, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { describe, expect } from "bun:test"
import { sql } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "@diveeoi/db/database/database"
import { create as createArtifact } from "@diveeoi/db/session/artifact-store"
import { makeArtifactHandlers } from "../../src/server/routes/instance/httpapi/handlers/artifact"
import { materializeCoenxSandboxInputs } from "../../src/tool/coenx-sandbox"
import { testEffect } from "../lib/effect"

const it = testEffect(Database.defaultLayer)

describe("Coenx artifact HTTP handler contract", () => {
  it.effect("lists, reads and deletes by session-scoped opaque ID without exposing host paths", () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service
      const suffix = randomUUID().replaceAll("-", "")
      const projectID = `prj_${suffix}`
      const sessionID = `ses_${suffix}`
      yield* db.run(sql`
        INSERT INTO project (id, worktree, time_created, time_updated, sandboxes)
        VALUES (${projectID}, '/tmp', 1, 1, '[]')
      `)
      yield* db.run(sql`
        INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated)
        VALUES (${sessionID}, ${projectID}, 'artifact-api', '/tmp', 'Artifact API', 'test', 1, 1)
      `)

      const storageRoot = yield* Effect.promise(() => mkdtemp(path.join(os.tmpdir(), "coenx-artifact-api-")))
      yield* Effect.addFinalizer(() => Effect.promise(() => rm(storageRoot, { recursive: true, force: true })))

      const payload = Buffer.from("verified Coenx artifact API fixture")
      const artifact = yield* createArtifact(db, storageRoot, {
        sessionID,
        virtualPath: "/artifacts/contract-fixture.bin",
        bytes: payload,
        mimeType: "application/octet-stream",
        sourceKind: "tool_output",
        sourceTool: "artifact-api-test",
      })
      const handlers = makeArtifactHandlers(db, storageRoot)

      const listed = yield* handlers.list(sessionID)
      expect(listed).toHaveLength(1)
      expect(listed[0]).toMatchObject({
        id: artifact.id,
        virtualPath: "/artifacts/contract-fixture.bin",
        sizeBytes: payload.byteLength,
        sha256: artifact.sha256,
      })
      expect(JSON.stringify(listed)).not.toContain(storageRoot)

      const read = yield* handlers.read(sessionID, artifact.id)
      expect(read.id).toBe(artifact.id)
      expect(Buffer.from(read.contentBase64, "base64")).toEqual(payload)
      expect(read.sha256).toBe(artifact.sha256)

      const foreign = yield* handlers.read(`ses_${randomUUID().replaceAll("-", "")}`, artifact.id).pipe(Effect.exit)
      expect(foreign._tag).toBe("Failure")

      const attachmentBytes = Buffer.from("read-only Coenx attachment")
      const uploaded = yield* handlers.upload(sessionID, {
        virtualPath: "/inputs/lesson/attachment.txt",
        mimeType: "text/plain",
        originalName: "attachment.txt",
        sourceKind: "attachment",
        contentBase64: attachmentBytes.toString("base64"),
      })
      expect(uploaded).toMatchObject({
        virtualPath: "/inputs/lesson/attachment.txt",
        sourceKind: "attachment",
        originalName: "attachment.txt",
        sizeBytes: attachmentBytes.byteLength,
      })
      const uploadedContent = yield* handlers.read(sessionID, uploaded.id)
      expect(Buffer.from(uploadedContent.contentBase64, "base64")).toEqual(attachmentBytes)
      const inputsRoot = yield* Effect.promise(() =>
        mkdtemp(path.join(os.tmpdir(), "coenx-sandbox-inputs-")),
      )
      yield* Effect.addFinalizer(() => Effect.promise(() => rm(inputsRoot, { recursive: true, force: true })))
      yield* materializeCoenxSandboxInputs(db, storageRoot, sessionID, inputsRoot)
      const materializedBytes = yield* Effect.promise(() =>
        readFile(path.join(inputsRoot, "lesson", "attachment.txt")),
      )
      const materializedStat = yield* Effect.promise(() => stat(path.join(inputsRoot, "lesson", "attachment.txt")))
      expect(materializedBytes).toEqual(attachmentBytes)
      expect(materializedStat.mode & 0o777).toBe(0o400)
      expect(yield* handlers.list(sessionID)).toHaveLength(2)

      const outsideInputs = yield* handlers.upload(sessionID, {
        virtualPath: "/artifacts/should-not-upload.txt",
        mimeType: "text/plain",
        originalName: "should-not-upload.txt",
        sourceKind: "attachment",
        contentBase64: attachmentBytes.toString("base64"),
      }).pipe(Effect.exit)
      expect(outsideInputs._tag).toBe("Failure")

      const invalidBase64 = yield* handlers.upload(sessionID, {
        virtualPath: "/inputs/invalid.txt",
        mimeType: "text/plain",
        originalName: "invalid.txt",
        sourceKind: "user_upload",
        contentBase64: "not-base64!",
      }).pipe(Effect.exit)
      expect(invalidBase64._tag).toBe("Failure")

      const unsafeName = yield* handlers.upload(sessionID, {
        virtualPath: "/inputs/../host-secret",
        mimeType: "text/plain",
        originalName: "host-secret",
        sourceKind: "attachment",
        contentBase64: attachmentBytes.toString("base64"),
      }).pipe(Effect.exit)
      expect(unsafeName._tag).toBe("Failure")

      const removed = yield* handlers.remove(sessionID, artifact.id)
      expect(removed.deleted).toBe(true)
      expect(yield* handlers.list(sessionID)).toHaveLength(1)
      expect((yield* handlers.remove(sessionID, artifact.id)).deleted).toBe(false)
      expect((yield* handlers.remove(sessionID, uploaded.id)).deleted).toBe(true)
      expect(yield* handlers.list(sessionID)).toHaveLength(0)
    }),
  )
})
