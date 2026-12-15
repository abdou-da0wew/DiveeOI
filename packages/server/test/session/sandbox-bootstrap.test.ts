import { describe, expect, test } from "bun:test"
import { coenxSandboxBootstrap } from "../../src/session/sandbox-bootstrap"

describe("Coenx sandbox session bootstrap", () => {
  test("injects the sandbox contract into local Linux sessions", () => {
    const prompt = coenxSandboxBootstrap({ platform: "linux", remote: undefined })
    expect(prompt).toContain("coenx_sandbox_exec")
    expect(prompt).toContain("/workspace: active project workspace, read-only")
    expect(prompt).toContain("/inputs")
    expect(prompt).toContain("/artifacts")
    expect(prompt).toContain("64 MiB tmpfs")
    expect(prompt).toContain("1 GiB")
    expect(prompt).toContain("ordinary")
    expect(prompt).toContain("fail-closed")
  })

  test("does not inject the local sandbox contract into remote or non-Linux sessions", () => {
    expect(coenxSandboxBootstrap({ platform: "linux", remote: { host: "example.invalid" } })).toBeUndefined()
    expect(coenxSandboxBootstrap({ platform: "darwin", remote: undefined })).toBeUndefined()
  })
})
