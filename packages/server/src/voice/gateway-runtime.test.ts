import { describe, expect, test } from "bun:test"
import path from "node:path"
import { resolveVoiceGatewayRuntime } from "./gateway-runtime"

const root = "/opt/diveeoi/bin"

describe("voice gateway runtime resolution", () => {
  test("prefers an explicitly configured packaged gateway", () => {
    const runtime = resolveVoiceGatewayRuntime({
      execPath: "/opt/diveeoi/bin/diveeoi",
      executableDirectory: root,
      sourceEntrypoint: "/repo/packages/voice/src/server.ts",
      env: { VOICE_GATEWAY_BIN: "/srv/voice/custom-gateway" },
      exists: (file) => file === "/srv/voice/custom-gateway",
      platform: "linux",
    })
    expect(runtime).toEqual({
      command: "/srv/voice/custom-gateway",
      args: [],
      mode: "packaged",
    })
  })

  test("finds the gateway companion beside a compiled DiveeOI binary", () => {
    const expected = path.join(root, "diveeoi-voice-gateway")
    const runtime = resolveVoiceGatewayRuntime({
      execPath: path.join(root, "diveeoi"),
      executableDirectory: root,
      sourceEntrypoint: "/repo/packages/voice/src/server.ts",
      env: {},
      exists: (file) => file === expected,
      platform: "linux",
    })
    expect(runtime?.command).toBe(expected)
    expect(runtime?.mode).toBe("packaged")
  })

  test("uses the TypeScript entrypoint only under a Bun development runtime", () => {
    const source = "/repo/packages/voice/src/server.ts"
    const runtime = resolveVoiceGatewayRuntime({
      execPath: "/home/user/.bun/bin/bun",
      executableDirectory: root,
      sourceEntrypoint: source,
      env: {},
      exists: (file) => file === source,
      platform: "linux",
    })
    expect(runtime).toEqual({
      command: "/home/user/.bun/bin/bun",
      args: [source],
      mode: "development",
    })
  })

  test("does not try to run TypeScript with a compiled application executable", () => {
    const source = "/repo/packages/voice/src/server.ts"
    expect(
      resolveVoiceGatewayRuntime({
        execPath: path.join(root, "diveeoi"),
        executableDirectory: root,
        sourceEntrypoint: source,
        env: {},
        exists: (file) => file === source,
        platform: "linux",
      }),
    ).toBeUndefined()
  })

  test("uses the platform-specific companion filename on Windows", () => {
    const expected = path.join(root, "diveeoi-voice-gateway.exe")
    const runtime = resolveVoiceGatewayRuntime({
      execPath: path.join(root, "diveeoi.exe"),
      executableDirectory: root,
      sourceEntrypoint: "C:/repo/packages/voice/src/server.ts",
      env: {},
      exists: (file) => file === expected,
      platform: "win32",
    })
    expect(runtime?.command).toBe(expected)
  })
})
