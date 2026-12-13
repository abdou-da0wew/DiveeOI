import { describe, expect, test } from "bun:test"
import { decodeCoenxSandboxOutput } from "../../src/tool/coenx-sandbox-runtime"

function record(relativePath: string, bytes: Uint8Array) {
  return Buffer.concat([Buffer.from(`${relativePath}\0${bytes.byteLength}\0`, "utf8"), Buffer.from(bytes)])
}

describe("Coenx sandbox output transfer", () => {
  test("decodes nested binary files from the private output channel", () => {
    const source = new TextEncoder().encode("packed-scene")
    const binary = new Uint8Array([0, 1, 2, 0, 255])
    const transferred = Buffer.concat([
      record("renders/lesson/scene.coenx4", source),
      record("assets/frame.bin", binary),
    ])
    const files = decodeCoenxSandboxOutput(transferred)
    expect(files.map((file) => file.relativePath)).toEqual(["renders/lesson/scene.coenx4", "assets/frame.bin"])
    expect(new TextDecoder().decode(files[0]!.bytes)).toBe("packed-scene")
    expect([...files[1]!.bytes]).toEqual([0, 1, 2, 0, 255])
  })

  test("rejects traversal, duplicate paths, malformed headers and truncated payloads", () => {
    expect(() => decodeCoenxSandboxOutput(record("../host-secret", new Uint8Array()))).toThrow()
    expect(() =>
      decodeCoenxSandboxOutput(
        Buffer.concat([
          record("same.txt", new TextEncoder().encode("one")),
          record("same.txt", new TextEncoder().encode("two")),
        ]),
      ),
    ).toThrow(/duplicate/)
    expect(() => decodeCoenxSandboxOutput(Buffer.from("broken-header"))).toThrow(/header/)
    const invalidSize = Buffer.from("broken.txt" + String.fromCharCode(0) + "not-a-size" + String.fromCharCode(0))
    expect(() => decodeCoenxSandboxOutput(invalidSize)).toThrow(/size/)
    const truncated = Buffer.from("broken.txt" + String.fromCharCode(0) + "5" + String.fromCharCode(0) + "x")
    expect(() => decodeCoenxSandboxOutput(truncated)).toThrow(/inside a file/)
  })
})
