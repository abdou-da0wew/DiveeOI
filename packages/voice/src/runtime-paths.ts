import path from "node:path"
import os from "node:os"

export interface VoiceRuntimePaths {
  packageDir: string
  dataDir: string
  nativeBinary: string
  modelsDir: string
  libDir: string
  cacheDir: string
  bundled: boolean
}

export function resolveVoiceRuntimePaths(options: {
  importMetaDir: string
  executablePath: string
  env: Record<string, string | undefined>
  platform?: NodeJS.Platform
}): VoiceRuntimePaths {
  const platform = options.platform ?? process.platform
  const pathApi = platform === "win32" ? path.win32 : path
  const executableDir = pathApi.dirname(options.executablePath)
  const importDir = options.importMetaDir
  const bundled = importDir.includes("$bunfs") || importDir.startsWith("B:/~BUN/")
  const packageDir = bundled ? executableDir : pathApi.resolve(importDir, "..")
  const developmentNativeDir = pathApi.resolve(packageDir, "../learning/native/voice")
  const dataDir = pathApi.resolve(
    options.env.DIVEEOI_VOICE_DATA_DIR ??
      (bundled ? path.join(executableDir, "voice-data") : developmentNativeDir),
  )
  const nativeBinary =
    options.env.DIVEEOI_VOICE_NATIVE_BIN ??
    pathApi.join(dataDir, bundled ? "bin" : "target/release", platform === "win32" ? "divee-voice.exe" : "divee-voice")
  const modelsDir = pathApi.resolve(options.env.DIVEEOI_VOICE_MODELS_DIR ?? pathApi.join(dataDir, "models"))
  const libDir = pathApi.resolve(options.env.DIVEEOI_VOICE_LIB_DIR ?? pathApi.join(dataDir, "lib"))
  const homeDir = options.env.HOME ?? options.env.USERPROFILE ?? os.homedir()
  const cacheDir = pathApi.resolve(
    options.env.DIVEEOI_VOICE_CACHE_DIR ??
      (bundled
        ? pathApi.join(homeDir, ".local/share/diveeoi/voice/cache")
        : pathApi.join(packageDir, "assets/cache")),
  )

  return { packageDir, dataDir, nativeBinary, modelsDir, libDir, cacheDir, bundled }
}
