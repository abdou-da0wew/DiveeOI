import path from "node:path"
import { existsSync } from "node:fs"

export interface VoiceGatewayRuntime {
  command: string
  args: string[]
  mode: "packaged" | "development"
}

export interface VoiceGatewayRuntimeOptions {
  execPath: string
  executableDirectory: string
  sourceEntrypoint: string
  env: Record<string, string | undefined>
  exists?: (file: string) => boolean
  platform?: NodeJS.Platform
}

export function resolveVoiceGatewayRuntime(
  options: VoiceGatewayRuntimeOptions,
): VoiceGatewayRuntime | undefined {
  const exists = options.exists ?? existsSync
  const platform = options.platform ?? process.platform
  const executableName = platform === "win32" ? "diveeoi-voice-gateway.exe" : "diveeoi-voice-gateway"
  const packagedPath =
    options.env.VOICE_GATEWAY_BIN ?? path.join(options.executableDirectory, executableName)

  if (exists(packagedPath)) {
    return { command: packagedPath, args: [], mode: "packaged" }
  }

  // A compiled DiveeOI executable is not a Bun executable by name. The Bun
  // runtime is embedded in it, but it cannot execute a TS gateway entrypoint
  // from a sibling checkout unless that source file is actually present.
  const isBunRuntime = path.basename(options.execPath).toLowerCase().startsWith("bun")
  if (isBunRuntime && exists(options.sourceEntrypoint)) {
    return {
      command: options.execPath,
      args: [options.sourceEntrypoint],
      mode: "development",
    }
  }
  return undefined
}
