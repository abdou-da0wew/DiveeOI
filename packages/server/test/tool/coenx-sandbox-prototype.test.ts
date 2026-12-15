import { describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const bubblewrap = Bun.which("bwrap")
const linux = process.platform === "linux"

describe("Coenx Bubblewrap isolation prototype", () => {
  test.skipIf(!linux || !bubblewrap)(
    "isolates host namespaces and enforces read-only workspace / writable artifacts",
    async () => {
      const root = await mkdtemp(path.join(os.tmpdir(), "coenx-bwrap-test-"))
      const workspace = path.join(root, "workspace")
      const artifacts = path.join(root, "artifacts")
      const hostNamespace = await readFile("/proc/self/ns/net", "utf8").catch(() => "")
      try {
        await Promise.all([mkdir(workspace), mkdir(artifacts)])
        await writeFile(path.join(workspace, "input.txt"), "fixture")

        const script = [
          "set -eu",
          "test -r /workspace/input.txt",
          "if touch /workspace/write-denied 2>/dev/null; then exit 21; fi",
          "touch /artifacts/output.bin",
          "test -f /artifacts/output.bin",
          "test ! -e /home",
          "test ! -e /dev/disk",
          "test ! -s /proc/net/route",
          "test -w /tmp",
          "readlink /proc/self/ns/net",
        ].join("; ")
        const result = Bun.spawnSync(
          [
            bubblewrap!,
            "--unshare-all",
            "--cap-drop",
            "ALL",
            "--die-with-parent",
            "--new-session",
            "--ro-bind",
            "/usr",
            "/usr",
            "--ro-bind",
            "/bin",
            "/bin",
            "--ro-bind",
            "/lib",
            "/lib",
            "--ro-bind",
            "/lib64",
            "/lib64",
            "--ro-bind",
            "/etc",
            "/etc",
            "--ro-bind",
            workspace,
            "/workspace",
            "--bind",
            artifacts,
            "/artifacts",
            "--tmpfs",
            "/tmp",
            "--proc",
            "/proc",
            "--dev",
            "/dev",
            "--chdir",
            "/workspace",
            "/bin/sh",
            "-c",
            script,
          ],
          { stdout: "pipe", stderr: "pipe", timeout: 10_000 },
        )

        expect(result.exitCode, new TextDecoder().decode(result.stderr)).toBe(0)
        const sandboxNamespace = new TextDecoder().decode(result.stdout).trim()
        expect(sandboxNamespace).not.toBe(hostNamespace.trim())
        const output = await readFile(path.join(artifacts, "output.bin"))
        expect(output.byteLength).toBe(0)
        await expect(readFile(path.join(workspace, "write-denied"))).rejects.toMatchObject({ code: "ENOENT" })
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    },
  )
})
