import { afterEach, describe, expect, it } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createVideoEncoderSelector, type EncoderProbeRunner } from "../src/render/video-encoder"
import { runBuffer } from "../src/render/process"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function makeFakeFfmpeg(mode: "fail" | "hang" | "succeed") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coenx-encoder-probe-"))
  temporaryDirectories.push(directory)
  const script = path.join(directory, "fake-ffmpeg.mjs")
  await writeFile(
    script,
    `const args = process.argv.slice(2)
if (args.includes("-encoders")) {
  console.log(" V....D h264_nvenc NVIDIA NVENC H.264 encoder")
} else if (args.includes("h264_nvenc")) {
  if (${JSON.stringify(mode)} === "fail") {
    console.error("Cannot initialize CUDA")
    process.exitCode = 1
  } else if (${JSON.stringify(mode)} === "hang") {
    setInterval(() => {}, 1_000)
  }
} else {
  console.error("Unexpected FFmpeg probe invocation")
  process.exitCode = 2
}
`,
  )
  const calls: Array<{ command: string; args: string[]; options: Parameters<EncoderProbeRunner>[2] }> = []
  const runner: EncoderProbeRunner = async (command, args, options) => {
    calls.push({ command, args, options })
    const result = await runBuffer(process.execPath, [script, ...args], options)
    return { stdout: result.stdout }
  }
  return { calls, select: createVideoEncoderSelector("fake-ffmpeg", runner, () => false) }
}

describe("native video encoder capability probe", () => {
  it("falls back when FFmpeg advertises NVENC but initialization fails", async () => {
    const fake = await makeFakeFfmpeg("fail")

    expect(await fake.select()).toBe("none")
    expect(fake.calls).toHaveLength(2)
    expect(fake.calls[0]?.args).toEqual(["-hide_banner", "-encoders"])
    expect(fake.calls[1]?.args).toEqual([
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=64x64:r=1:d=1",
      "-frames:v",
      "1",
      "-an",
      "-c:v",
      "h264_nvenc",
      "-preset",
      "p1",
      "-f",
      "null",
      "-",
    ])
  })

  it("selects and caches NVENC after a successful one-frame initialization", async () => {
    const fake = await makeFakeFfmpeg("succeed")

    expect(await fake.select()).toBe("nvenc")
    expect(await fake.select()).toBe("nvenc")
    expect(fake.calls).toHaveLength(2)
    expect(fake.calls.every((call) => call.options.maxOutputBytes > 0 && call.options.maxStderrBytes > 0)).toBe(true)
    expect(fake.calls.every((call) => call.options.timeoutMs === 2_000)).toBe(true)
  })

  it("falls back when NVENC initialization exceeds its hard timeout", async () => {
    const fake = await makeFakeFfmpeg("hang")
    const startedAt = Date.now()

    expect(await fake.select()).toBe("none")
    expect(Date.now() - startedAt).toBeLessThan(5_000)
    expect(fake.calls).toHaveLength(2)
  })

  it("skips every probe when GPU acceleration is disabled", async () => {
    let calls = 0
    const select = createVideoEncoderSelector("unused-ffmpeg", async () => {
      calls++
      return { stdout: Buffer.alloc(0) }
    }, () => true)

    expect(await select()).toBe("none")
    expect(calls).toBe(0)
  })
})
