import { runBuffer } from "./process"

export type VideoEncoder = "nvenc" | "none"

export interface EncoderProbeRunOptions {
  maxOutputBytes: number
  maxStderrBytes: number
  timeoutMs: number
}

export type EncoderProbeRunner = (
  command: string,
  args: string[],
  options: EncoderProbeRunOptions,
) => Promise<{ stdout: Buffer }>

const PROBE_TIMEOUT_MS = 2_000
const PROBE_STDOUT_LIMIT = 256 * 1024
const PROBE_STDERR_LIMIT = 16 * 1024
const PROBE_OPTIONS: EncoderProbeRunOptions = {
  timeoutMs: PROBE_TIMEOUT_MS,
  maxOutputBytes: PROBE_STDOUT_LIMIT,
  maxStderrBytes: PROBE_STDERR_LIMIT,
}

const runtimeProbeArgs = [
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
]

async function runProbe(command: string, args: string[], options: EncoderProbeRunOptions) {
  return runBuffer(command, args, options)
}

/** Creates an independently cached selector so probe behavior can be tested without global state. */
export function createVideoEncoderSelector(
  command: string,
  run: EncoderProbeRunner = runProbe,
  gpuDisabled: () => boolean = () => process.env.DIVEEOI_GPU === "off",
) {
  let cached: Promise<VideoEncoder> | undefined

  async function probe(): Promise<VideoEncoder> {
    try {
      const { stdout } = await run(command, ["-hide_banner", "-encoders"], PROBE_OPTIONS)
      if (!/\bh264_nvenc\b/.test(stdout.toString("utf8"))) return "none"

      // This startup capability check initializes NVENC on a synthetic frame. The later render
      // process remains separate so real encoding errors are reported to the caller unchanged.
      await run(command, runtimeProbeArgs, PROBE_OPTIONS)
      return "nvenc"
    } catch {
      return "none"
    }
  }

  return function selectVideoEncoder(): Promise<VideoEncoder> {
    if (gpuDisabled()) return Promise.resolve("none")
    cached ??= probe()
    return cached
  }
}

export const selectVideoEncoder = createVideoEncoderSelector(process.env.COENX_VIDEO_FFMPEG ?? "ffmpeg")
