import { describe, expect, test } from "bun:test"
import path from "node:path"
import { resolveVoiceRuntimePaths } from "./runtime-paths"

describe("voice runtime data paths", () => {
  test("uses repository-native assets in development", () => {
    const paths = resolveVoiceRuntimePaths({
      importMetaDir: "/repo/packages/voice/src",
      executablePath: "/home/user/.bun/bin/bun",
      env: {},
      platform: "linux",
    })
    expect(paths.bundled).toBe(false)
    expect(paths.packageDir).toBe("/repo/packages/voice")
    expect(paths.dataDir).toBe("/repo/packages/learning/native/voice")
    expect(paths.nativeBinary).toBe(
      "/repo/packages/learning/native/voice/target/release/divee-voice",
    )
    expect(paths.modelsDir).toBe("/repo/packages/learning/native/voice/models")
    expect(paths.libDir).toBe("/repo/packages/learning/native/voice/lib")
  })

  test("uses sidecar data beside the compiled gateway", () => {
    const paths = resolveVoiceRuntimePaths({
      importMetaDir: "/$bunfs/root/packages/voice/src",
      executablePath: "/opt/diveeoi/bin/diveeoi-voice-gateway",
      env: { HOME: "/home/user" },
      platform: "linux",
    })
    expect(paths.bundled).toBe(true)
    expect(paths.dataDir).toBe("/opt/diveeoi/bin/voice-data")
    expect(paths.nativeBinary).toBe("/opt/diveeoi/bin/voice-data/bin/divee-voice")
    expect(paths.modelsDir).toBe("/opt/diveeoi/bin/voice-data/models")
    expect(paths.libDir).toBe("/opt/diveeoi/bin/voice-data/lib")
    expect(paths.cacheDir).toBe(
      path.join("/home/user", ".local/share/diveeoi/voice/cache"),
    )
  })

  test("allows operators to override native data locations", () => {
    const paths = resolveVoiceRuntimePaths({
      importMetaDir: "/$bunfs/root/packages/voice/src",
      executablePath: "/opt/diveeoi/bin/diveeoi-voice-gateway",
      env: {
        DIVEEOI_VOICE_DATA_DIR: "/srv/diveeoi/voice-data",
        DIVEEOI_VOICE_NATIVE_BIN: "/srv/bin/divee-voice",
        DIVEEOI_VOICE_MODELS_DIR: "/mnt/models/voice",
        DIVEEOI_VOICE_LIB_DIR: "/srv/lib",
        DIVEEOI_VOICE_CACHE_DIR: "/var/cache/diveeoi/voice",
      },
      platform: "linux",
    })
    expect(paths.dataDir).toBe("/srv/diveeoi/voice-data")
    expect(paths.nativeBinary).toBe("/srv/bin/divee-voice")
    expect(paths.modelsDir).toBe("/mnt/models/voice")
    expect(paths.libDir).toBe("/srv/lib")
    expect(paths.cacheDir).toBe("/var/cache/diveeoi/voice")
  })

  test("uses the Windows native sidecar filename", () => {
    const paths = resolveVoiceRuntimePaths({
      importMetaDir: "B:/~BUN/root/packages/voice/src",
      executablePath: "C:/Program Files/DiveeOI/diveeoi-voice-gateway.exe",
      env: {},
      platform: "win32",
    })
    expect(paths.nativeBinary).toBe(
      path.win32.join("C:/Program Files/DiveeOI", "voice-data", "bin", "divee-voice.exe"),
    )
  })
})
