import { createHash, randomUUID } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { describe, expect } from "bun:test"
import { packCoenx } from "@diveeoi/coenx-video/container"
import type { VideoComposition } from "@diveeoi/coenx-video/model"
import { sql } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "@diveeoi/db/database/database"
import { read as readArtifact, list as listArtifacts } from "@diveeoi/db/session/artifact-store"
import { registerCoenxArtifact } from "../../src/tool/coenx-artifact"
import { testEffect } from "../lib/effect"

const it = testEffect(Database.defaultLayer)

const composition: VideoComposition = {
  version: 1,
  id: "coenx-artifact-registration",
  title: "Artifact registration fixture",
  stage: { width: 320, height: 180, fps: 24 },
  scenes: [{ id: "main", durationFrames: 24, background: "#10131b", nodes: [] }],
}

describe("Coenx packed artifact registration", () => {
  it.effect("catalogs packed bytes with a verified SHA-256 and replaces the same virtual artifact", () =>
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
        VALUES (${sessionID}, ${projectID}, 'coenx-artifact', '/tmp', 'Coenx artifact', 'test', 1, 1)
      `)

      const root = yield* Effect.promise(() => mkdtemp(path.join(os.tmpdir(), "coenx-artifact-e2e-")))
      const projectRoot = path.join(root, "project")
      const storageRoot = path.join(root, "catalog")
      yield* Effect.promise(() => mkdir(projectRoot, { recursive: true }))
      yield* Effect.addFinalizer(() => Effect.promise(() => rm(root, { recursive: true, force: true })))

      const outputPath = path.join(projectRoot, "lesson.coenx4")
      yield* Effect.promise(() => packCoenx({ composition, projectRoot, outputPath }))
      const packedBytes = yield* Effect.promise(() => readFile(outputPath))
      const virtualPath = "/artifacts/lesson.coenx4"
      const first = yield* registerCoenxArtifact(db, storageRoot, {
        sessionID,
        outputPath,
        virtualPath,
        sourceTool: "coenx_video_pack",
        originalName: "lesson.coenx4",
        metadata: { lesson: true, lessonSource: { bookId: "book-private", chunkId: "chunk-private", sourceVerified: true } },
      })
      const stored = yield* readArtifact(db, storageRoot, sessionID, first.id)
      expect(stored.bytes).toEqual(packedBytes)
      expect(stored.record.sha256).toBe(createHash("sha256").update(packedBytes).digest("hex"))
      expect(stored.record.size_bytes).toBe(packedBytes.byteLength)
      expect(stored.record.metadata).toMatchObject({
        lesson: true,
        lessonSource: { bookId: "book-private", chunkId: "chunk-private", sourceVerified: true },
      })

      const second = yield* registerCoenxArtifact(db, storageRoot, {
        sessionID,
        outputPath,
        virtualPath,
        sourceTool: "coenx_video_lesson",
        originalName: "lesson.coenx4",
      })
      expect(second.id).not.toBe(first.id)
      expect(yield* listArtifacts(db, sessionID)).toHaveLength(1)
      expect((yield* readArtifact(db, storageRoot, sessionID, first.id).pipe(Effect.exit))._tag).toBe("Failure")
      expect((yield* readArtifact(db, storageRoot, sessionID, second.id)).record.sha256).toBe(first.sha256)

      const mp4Path = path.join(projectRoot, "preview.mp4")
      yield* Effect.promise(() => writeFile(mp4Path, Buffer.from("mp4-fixture")))
      const mp4Artifact = yield* registerCoenxArtifact(db, storageRoot, {
        sessionID,
        outputPath: mp4Path,
        virtualPath: "/artifacts/preview.mp4",
        sourceTool: "coenx_video_export",
        originalName: "preview.mp4",
      })
      expect(mp4Artifact.mime_type).toBe("video/mp4")

      const audioPath = path.join(projectRoot, "narration.wav")
      yield* Effect.promise(() => writeFile(audioPath, Buffer.from("wav-fixture")))
      const audioArtifact = yield* registerCoenxArtifact(db, storageRoot, {
        sessionID,
        outputPath: audioPath,
        virtualPath: "/artifacts/narration.wav",
        sourceTool: "coenx_video_make_audio",
        originalName: "narration.wav",
      })
      expect(audioArtifact.mime_type).toBe("audio/wav")
      expect(yield* listArtifacts(db, sessionID)).toHaveLength(3)
    }),
  )
})
