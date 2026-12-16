import { describe, expect, it } from "bun:test"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { compileInteractiveProject } from "../src/compiler/interactive"
import { migrateCompositionToLatest } from "../src/model/migrate-composition-v2"
import type { VideoComposition } from "../src/model/types"

const legacy: VideoComposition = {
  version: 1,
  id: "interactive-latest-write",
  title: "Interactive latest write",
  stage: { width: 320, height: 180, fps: 30 },
  scenes: [{ id: "main", durationFrames: 1, nodes: [] }],
}

async function withProject(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), "coenx-interactive-latest-"))
  try {
    await mkdir(path.join(root, "exports"), { recursive: true })
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe("interactive compiler latest-write contract", () => {
  it("normalizes legacy v1 input and writes composition v2", async () => {
    await withProject(async (projectRoot) => {
      const result = await compileInteractiveProject(legacy, {
        projectRoot,
        outputDirectory: "exports/legacy",
      })
      const serialized = JSON.parse(await readFile(result.compositionFile, "utf8"))
      expect(serialized.version).toBe(2)
      expect(serialized.prefabs).toEqual([])
    })
  })

  it("keeps native v2 input at the latest schema on output", async () => {
    await withProject(async (projectRoot) => {
      const latest = migrateCompositionToLatest(legacy)
      const result = await compileInteractiveProject(latest, {
        projectRoot,
        outputDirectory: "exports/v2",
      })
      const serialized = JSON.parse(await readFile(result.compositionFile, "utf8"))
      expect(serialized).toMatchObject(latest)
    })
  })

  it("rejects v2-only features the current player cannot execute", async () => {
    await withProject(async (projectRoot) => {
      const latest = migrateCompositionToLatest(legacy)
      latest.scenes[0]!.nodes.push({ kind: "group", id: "unsupported-group", children: [] })
      await expect(
        compileInteractiveProject(latest, {
          projectRoot,
          outputDirectory: "exports/unsupported",
        }),
      ).rejects.toThrow(/Current Coenx runtime cannot execute v2/)
    })
  })
})
