import { describe, expect, test } from "bun:test"
import { lstat, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createZip, readZip, crc32 } from "../src/container/zip"
import { packCoenx, unpackCoenx, validateCoenx, CONTAINER_VERSION } from "../src/container/pack"
import type { VideoComposition } from "../src/model/types"

function composition(): VideoComposition {
  return {
    version: 1,
    id: "container-test",
    title: "Container test",
    stage: { width: 320, height: 180, fps: 10 },
    assets: { dot: "dot.png" },
    scenes: [
      {
        id: "intro",
        durationFrames: 20,
        nodes: [{ kind: "image", id: "img", x: 10, y: 10, width: 40, height: 40, asset: "dot" }],
        interactions: [
          {
            id: "jump-cta",
            trigger: { type: "click", targetId: "img" },
            actions: [{ type: "goto", sceneId: "outro" }],
          },
        ],
      },
      {
        id: "outro",
        durationFrames: 20,
        nodes: [{ kind: "text", id: "t", x: 100, y: 50, width: 120, height: 30, text: "The end" }],
      },
    ],
  }
}

async function workspace() {
  return mkdtemp(path.join(os.tmpdir(), "coenx-container-"))
}

describe("zip primitives", () => {
  test("crc32 is the standard polynomial", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926)
  })

  test("round-trips deflate and store entries", () => {
    const zip = createZip([
      { name: "text.txt", data: "hello coenx" },
      { name: "media/blob.bin", data: Buffer.from([1, 2, 3, 4, 5]), compress: false },
    ])
    const entries = readZip(zip)
    expect(entries.get("text.txt")!.toString()).toBe("hello coenx")
    expect([...entries.get("media/blob.bin")!]).toEqual([1, 2, 3, 4, 5])
  })

  test("detects corruption", () => {
    const zip = createZip([{ name: "a.txt", data: "hello coenx" }])
    const bytes = Buffer.from(zip)
    bytes[40] ^= 0xff
    expect(() => readZip(bytes)).toThrow()
  })
})

describe(".coenx4 container", () => {
  test("pack -> unpack -> validate round-trip with embedded media", async () => {
    const root = await workspace()
    try {
      await writeFile(
        path.join(root, "dot.png"),
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
          "base64",
        ),
      )
      const out = path.join(root, "out.coenx4")
      const packed = await packCoenx({
        composition: composition(),
        projectRoot: root,
        outputPath: out,
        renderer: "canvas",
      })
      expect(packed.manifest.version).toBe(CONTAINER_VERSION)
      expect(packed.manifest.media.length).toBeGreaterThan(0)
      const entries = readZip(await readFile(out))
      const publicManifest = JSON.parse(entries.get("coenx.json")!.toString("utf8"))
      expect(Object.keys(publicManifest).sort()).toEqual(
        [
          "format",
          "version",
          "title",
          "compositionId",
          "stage",
          "totalFrames",
          "durationSeconds",
          "created",
          "generator",
          "renderer",
          "media",
          "fonts",
        ].sort(),
      )
      expect(publicManifest).not.toHaveProperty("meta")
      expect(publicManifest).not.toHaveProperty("bookId")
      expect(publicManifest).not.toHaveProperty("chunkId")
      expect(publicManifest).not.toHaveProperty("sourceVerified")
      const info = await stat(out)
      expect(info.size).toBe(packed.bytes)

      // The archive must also pass an external integrity listing if unzip exists.
      const probe = Bun.spawnSync(["unzip", "-t", out], { stdout: "pipe", stderr: "pipe" })
      if (probe.exitCode === 0) {
        expect(probe.stdout.toString()).toContain("No errors detected")
      }

      const unpacked = await unpackCoenx(out, path.join(root, "unpacked"))
      expect(unpacked.files).toBeGreaterThanOrEqual(3)
      const compositionCopy = JSON.parse(await readFile(path.join(root, "unpacked", "composition.json"), "utf8"))
      expect(compositionCopy.version).toBe(2)
      expect(compositionCopy.assets.dot.startsWith("data:image/png;base64,")).toBe(true)

      const validation = await validateCoenx(out)
      expect(validation.ok).toBe(true)
      expect(validation.issues).toEqual([])
      expect(validation.manifest!.compositionId).toBe("container-test")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 60000)

  test("packs schema-v2 payloads and refuses containers the current player cannot execute", async () => {
    const root = await workspace()
    try {
      const output = path.join(root, "v2.coenx4")
      const compositionV2 = {
        version: 2 as const,
        id: "container-v2",
        title: "Container v2",
        stage: { width: 320, height: 180, fps: 10 },
        scenes: [{ id: "main", durationFrames: 12, nodes: [] }],
        prefabs: [],
      }
      await packCoenx({ composition: compositionV2, projectRoot: root, outputPath: output })
      const entries = readZip(await readFile(output))
      const serialized = JSON.parse(entries.get("composition.json")!.toString("utf8"))
      expect(serialized.version).toBe(2)
      expect((await validateCoenx(output)).ok).toBe(true)

      const unpacked = await unpackCoenx(output, path.join(root, "v2-unpacked"))
      expect(unpacked.files).toBeGreaterThanOrEqual(3)
      const normalized = JSON.parse(await readFile(path.join(root, "v2-unpacked", "composition.json"), "utf8"))
      expect(normalized.version).toBe(2)

      const unsupported = {
        ...compositionV2,
        scenes: [
          {
            ...compositionV2.scenes[0]!,
            nodes: [{ kind: "group" as const, id: "group", children: [] }],
          },
        ],
      }
      await expect(
        packCoenx({ composition: unsupported, projectRoot: root, outputPath: path.join(root, "unsupported.coenx4") }),
      ).rejects.toThrow(/Phase 4/)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 60000)

  test("refuses to overwrite an existing container unless overwrite is explicit", async () => {
    const root = await workspace()
    try {
      await writeFile(
        path.join(root, "dot.png"),
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
          "base64",
        ),
      )
      const out = path.join(root, "existing.coenx4")
      await writeFile(out, "keep-this-file")

      await expect(
        packCoenx({
          composition: composition(),
          projectRoot: root,
          outputPath: out,
          renderer: "canvas",
          overwrite: false,
        }),
      ).rejects.toThrow()

      expect(await readFile(out, "utf8")).toBe("keep-this-file")

      const packed = await packCoenx({
        composition: composition(),
        projectRoot: root,
        outputPath: out,
        renderer: "canvas",
        overwrite: true,
      })
      expect(packed.bytes).toBe((await stat(out)).size)
      expect(await readFile(out)).not.toEqual(Buffer.from("keep-this-file"))

      const protectedFile = path.join(root, "protected.txt")
      await writeFile(protectedFile, "must-not-be-modified")
      await rm(out)
      await symlink(protectedFile, out)
      await packCoenx({
        composition: composition(),
        projectRoot: root,
        outputPath: out,
        renderer: "canvas",
        overwrite: true,
      })
      expect((await lstat(out)).isSymbolicLink()).toBe(false)
      expect(await readFile(protectedFile, "utf8")).toBe("must-not-be-modified")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 60000)

  test("rejects interaction jumps to missing scenes", async () => {
    const root = await workspace()
    try {
      const bad = composition()
      bad.scenes[0]!.interactions![0]!.actions = [{ type: "goto", sceneId: "nope" }]
      const out = path.join(root, "bad.coenx4")
      // Composition validation runs at pack time and must fail first.
      await expect(packCoenx({ composition: bad, projectRoot: root, outputPath: out })).rejects.toThrow("nope")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 60000)

  test("refuses unsafe entry names on unpack", async () => {
    const root = await workspace()
    try {
      const out = path.join(root, "evil.coenx4")
      const { createZip: zip } = await import("../src/container/zip")
      await writeFile(out, zip([{ name: "../escape.txt", data: "nope" }]))
      await expect(unpackCoenx(out, path.join(root, "evil-out"))).rejects.toThrow("unsafe container entry")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
