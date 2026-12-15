import { createHash } from "node:crypto"
import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { packCoenx } from "@diveeoi/coenx-video/container"
import type { VideoComposition } from "@diveeoi/coenx-video/model"
import { createZip, readZip } from "../../../coenx-video/src/container/zip"
import { COENX_REQUIRED_VERIFICATION_GATES, normalizeCoenxContainerValidation, resolveCoenxVerificationState, validateCoenxContainerForVerification } from "../../src/tool/coenx-video-verification"

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
function composition(title = "Verifier fixture"): VideoComposition {
  return { version: 1, id: "verification-fixture", title, stage: { width: 320, height: 180, fps: 24 }, scenes: [{ id: "main", durationFrames: 24, background: "#10131b", nodes: [] }] }
}
const temporaryDirectory = () => mkdtemp(path.join(os.tmpdir(), "coenx-verification-regression-"))
async function writeArchive(directory: string, entries: Map<string, Buffer>, filename: string) {
  const filepath = path.join(directory, filename)
  await writeFile(filepath, createZip([...entries].map(([name, data]) => ({ name, data }))))
  return filepath
}

describe("Coenx container verification result", () => {
  test("fails closed when a real .coenx4 validator result has ok:false", async () => {
    const directory = await temporaryDirectory()
    try {
      const filepath = path.join(directory, "invalid.coenx4")
      await writeFile(filepath, createZip([{ name: "composition.json", data: "{}" }]))
      const decision = await validateCoenxContainerForVerification(filepath)
      expect(decision.ok).toBe(false)
      if (!decision.ok) expect(decision.error.length).toBeGreaterThan(0)
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  test("does not expose a missing artifact's absolute filesystem path", async () => {
    const missingPath = path.join(os.tmpdir(), "coenx-private-path-does-not-exist.coenx4")
    const decision = await validateCoenxContainerForVerification(missingPath)
    expect(decision.ok).toBe(false)
    if (!decision.ok) expect(decision.error).not.toContain(missingPath)
  })

  test("fails closed for missing or malformed validator results", () => {
    expect(normalizeCoenxContainerValidation(undefined)).toMatchObject({ ok: false })
    expect(normalizeCoenxContainerValidation({})).toMatchObject({ ok: false })
    expect(normalizeCoenxContainerValidation({ ok: "true" })).toMatchObject({ ok: false })
  })

  test("accepts only an explicit ok:true validator result", () => {
    const value = { ok: true, issues: [], manifest: { version: 4 } }
    expect(normalizeCoenxContainerValidation(value)).toEqual({ ok: true, validated: value })
  })

  test("keeps a valid preview in VERIFYING while any required gate is absent", () => {
    const state = resolveCoenxVerificationState({ artifactHash: true, sourceHash: true, containerStructure: true })
    expect(state.status).toBe("VERIFYING")
    expect(state.missing).toContain("engineVersions")
    expect(state.missing).toContain("runtimePlayback")
  })

  test("allows VERIFIED-OK only when every required gate is explicitly true", () => {
    const gates = Object.fromEntries(COENX_REQUIRED_VERIFICATION_GATES.map((gate) => [gate, true]))
    expect(resolveCoenxVerificationState(gates).status).toBe("VERIFIED-OK")
    expect(resolveCoenxVerificationState({ ...gates, appPreview: false }).status).toBe("VERIFYING")
  })

  test("binds the verification result to exact archive and composition SHA-256 values", async () => {
    const directory = await temporaryDirectory()
    try {
      const filepath = path.join(directory, "valid.coenx4")
      await packCoenx({ composition: composition(), projectRoot: directory, outputPath: filepath })
      const bytes = await readFile(filepath)
      const source = readZip(bytes).get("composition.json")!
      const decision = await validateCoenxContainerForVerification(filepath)
      expect(decision).toMatchObject({ ok: true, artifactSha256: hash(bytes), sourceSha256: hash(source) })
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  test("rejects a container whose standalone player runtime is missing", async () => {
    const directory = await temporaryDirectory()
    try {
      const validPath = path.join(directory, "valid.coenx4")
      await packCoenx({ composition: composition(), projectRoot: directory, outputPath: validPath })
      const entries = readZip(await readFile(validPath))
      entries.delete("player.html")
      const filepath = await writeArchive(directory, entries, "missing-player.coenx4")
      const decision = await validateCoenxContainerForVerification(filepath)
      expect(decision.ok).toBe(false)
      if (!decision.ok) expect(decision.error).toContain("player.html")
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  test("rejects a manifest that references a missing media asset", async () => {
    const directory = await temporaryDirectory()
    try {
      const withAsset: VideoComposition = {
        ...composition(),
        assets: { pixel: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" },
        scenes: [{ id: "main", durationFrames: 24, background: "#10131b", nodes: [{ id: "pixel", kind: "image", x: 0, y: 0, width: 1, height: 1, asset: "pixel" }] }],
      }
      const validPath = path.join(directory, "with-media.coenx4")
      await packCoenx({ composition: withAsset, projectRoot: directory, outputPath: validPath })
      const entries = readZip(await readFile(validPath))
      const manifest = JSON.parse(entries.get("coenx.json")!.toString("utf8")) as { media: string[] }
      expect(manifest.media.length).toBeGreaterThan(0)
      entries.delete(manifest.media[0]!)
      const filepath = await writeArchive(directory, entries, "missing-media.coenx4")
      const decision = await validateCoenxContainerForVerification(filepath)
      expect(decision.ok).toBe(false)
      if (!decision.ok) expect(decision.error).toContain("missing media")
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  test("rejects a container with a CRC-corrupted media payload", async () => {
    const directory = await temporaryDirectory()
    try {
      const compositionWithAsset: VideoComposition = {
        ...composition(),
        assets: { pixel: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" },
        scenes: [{ id: "main", durationFrames: 24, background: "#10131b", nodes: [{ id: "pixel", kind: "image", x: 0, y: 0, width: 1, height: 1, asset: "pixel" }] }],
      }
      const validPath = path.join(directory, "with-media.coenx4")
      await packCoenx({ composition: compositionWithAsset, projectRoot: directory, outputPath: validPath })
      const entries = readZip(await readFile(validPath))
      const manifest = JSON.parse(entries.get("coenx.json")!.toString("utf8")) as { media: string[] }
      const archive = await readFile(validPath)
      const endRecord = archive.length - 22
      let cursor = archive.readUInt32LE(endRecord + 16)
      const count = archive.readUInt16LE(endRecord + 10)
      let payloadOffset = -1
      for (let index = 0; index < count; index++) {
        const nameLength = archive.readUInt16LE(cursor + 28)
        const extraLength = archive.readUInt16LE(cursor + 30)
        const commentLength = archive.readUInt16LE(cursor + 32)
        const name = archive.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8")
        if (name === manifest.media[0]) {
          const localOffset = archive.readUInt32LE(cursor + 42)
          const localNameLength = archive.readUInt16LE(localOffset + 26)
          const localExtraLength = archive.readUInt16LE(localOffset + 28)
          payloadOffset = localOffset + 30 + localNameLength + localExtraLength
          break
        }
        cursor += 46 + nameLength + extraLength + commentLength
      }
      expect(payloadOffset).toBeGreaterThanOrEqual(0)
      archive[payloadOffset] ^= 0xff
      const corruptedPath = path.join(directory, "corrupted-media.coenx4")
      await writeFile(corruptedPath, archive)
      const decision = await validateCoenxContainerForVerification(corruptedPath)
      expect(decision.ok).toBe(false)
      if (!decision.ok) expect(decision.error).toMatch(/CRC|corrupt|invalid code lengths/i)
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  test("a changed source produces a different artifact and source hash", async () => {
    const directory = await temporaryDirectory()
    try {
      const filepath = path.join(directory, "mutable.coenx4")
      await packCoenx({ composition: composition("Version one"), projectRoot: directory, outputPath: filepath })
      const first = await validateCoenxContainerForVerification(filepath)
      await packCoenx({ composition: composition("Version two"), projectRoot: directory, outputPath: filepath, overwrite: true })
      const second = await validateCoenxContainerForVerification(filepath)
      expect(first.ok).toBe(true)
      expect(second.ok).toBe(true)
      if (first.ok && second.ok) {
        expect(second.artifactSha256).not.toBe(first.artifactSha256)
        expect(second.sourceSha256).not.toBe(first.sourceSha256)
      }
    } finally { await rm(directory, { recursive: true, force: true }) }
  })
})
