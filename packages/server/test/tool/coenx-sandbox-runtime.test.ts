import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readlink, readdir, rm, stat, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  createCoenxSandboxMounts,
  disposeCoenxSandboxRun,
  disposeCoenxSandboxSession,
  normalizeCoenxSandboxCwd,
  normalizeCoenxVirtualPath,
  decodeCoenxSandboxOutput,
  probeCoenxSandbox,
  recoverCoenxSandboxSession,
  recoverCoenxSandboxStorage,
  runCoenxSandboxCommand,
} from "../../src/tool/coenx-sandbox-runtime"

const bwrapAvailable = process.platform === "linux" && Boolean(Bun.which("bwrap"))

describe("Coenx sandbox runtime", () => {
  test("normalizes only canonical virtual mount paths", () => {
    expect(normalizeCoenxVirtualPath("/inputs/lesson/source.cml")).toBe("/inputs/lesson/source.cml")
    expect(normalizeCoenxSandboxCwd()).toBe("/workspace")
    expect(normalizeCoenxSandboxCwd("/artifacts/render")).toBe("/artifacts/render")
    expect(() => normalizeCoenxVirtualPath("../secret")).toThrow()
    expect(() => normalizeCoenxVirtualPath("/workspace/../home/user")).toThrow()
    expect(() => normalizeCoenxVirtualPath("/workspace//source.cml")).toThrow()
    expect(() => normalizeCoenxVirtualPath("/home/user")).toThrow()
    expect(() => normalizeCoenxVirtualPath("/workspace\\secret")).toThrow()
  })

  test("rejects symlinked workspace, docs, and storage roots", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-sandbox-symlink-"))
    const workspace = path.join(root, "workspace")
    const docs = path.join(root, "docs")
    const storage = path.join(root, "storage")
    const workspaceLink = path.join(root, "workspace-link")
    const docsLink = path.join(root, "docs-link")
    const storageLink = path.join(root, "storage-link")
    await Promise.all([mkdir(workspace), mkdir(docs), mkdir(storage)])
    await Promise.all([
      symlink(workspace, workspaceLink),
      symlink(docs, docsLink),
      symlink(storage, storageLink),
    ])
    try {
      await expect(
        createCoenxSandboxMounts({
          storageRoot: storage,
          sessionID: "ses_workspace_link",
          workspace: workspaceLink,
          docs,
        }),
      ).rejects.toThrow(/symlink|canonical/)
      await expect(
        createCoenxSandboxMounts({
          storageRoot: storage,
          sessionID: "ses_docs_link",
          workspace,
          docs: docsLink,
        }),
      ).rejects.toThrow(/symlink|canonical/)
      await expect(
        createCoenxSandboxMounts({
          storageRoot: storageLink,
          sessionID: "ses_storage_link",
          workspace,
          docs,
        }),
      ).rejects.toThrow()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("allocates isolated per-run mounts and removes them by session", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-supervisor-test-"))
    const workspace = path.join(root, "workspace")
    const docs = path.join(root, "docs")
    const storage = path.join(root, "storage")
    await Promise.all([mkdir(workspace), mkdir(docs)])
    try {
      const first = await createCoenxSandboxMounts({
        storageRoot: storage,
        sessionID: "ses_alpha",
        workspace,
        docs,
      })
      const second = await createCoenxSandboxMounts({
        storageRoot: storage,
        sessionID: "ses_alpha",
        workspace,
        docs,
      })
      const other = await createCoenxSandboxMounts({
        storageRoot: storage,
        sessionID: "ses_beta",
        workspace,
        docs,
      })
      expect(first.runRoot).not.toBe(second.runRoot)
      expect(first.sessionRoot).toBe(second.sessionRoot)
      expect(first.sessionRoot).not.toBe(other.sessionRoot)
      expect((await stat(first.sessionRoot)).mode & 0o777).toBe(0o700)
      expect((await stat(first.inputs)).isDirectory()).toBe(true)
      const staleRun = path.join(first.sessionRoot, "stale-run")
      await mkdir(staleRun)
      await writeFile(path.join(staleRun, ".owner"), "99999999:1")
      await recoverCoenxSandboxSession(storage, "ses_alpha")
      await expect(stat(staleRun)).rejects.toMatchObject({ code: "ENOENT" })
      expect((await stat(first.runRoot)).isDirectory()).toBe(true)
      expect((await stat(second.runRoot)).isDirectory()).toBe(true)
      await writeFile(path.join(other.runRoot, ".owner"), "99999999:1")
      await recoverCoenxSandboxStorage(storage)
      await expect(stat(other.runRoot)).rejects.toMatchObject({ code: "ENOENT" })
      expect((await stat(first.runRoot)).isDirectory()).toBe(true)
      expect((await stat(second.runRoot)).isDirectory()).toBe(true)
      await disposeCoenxSandboxRun(first)
      await disposeCoenxSandboxSession(storage, "ses_alpha")
      await expect(stat(first.sessionRoot)).rejects.toMatchObject({ code: "ENOENT" })
      expect((await stat(other.sessionRoot)).isDirectory()).toBe(true)
      await disposeCoenxSandboxSession(storage, "ses_beta")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test.skipIf(!bwrapAvailable)("isolates namespaces and enforces the read-only / writable mount contract", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-sandbox-e2e-"))
    const workspace = path.join(root, "workspace")
    const inputs = path.join(root, "inputs")
    const artifacts = path.join(root, "artifacts")
    const docs = path.join(root, "docs")
    const siblingInputs = path.join(root, "sibling-session-inputs")
    await Promise.all([mkdir(workspace), mkdir(inputs), mkdir(artifacts), mkdir(docs), mkdir(siblingInputs)])
    await Promise.all([
      writeFile(path.join(workspace, "source.cml"), "workspace input"),
      writeFile(path.join(inputs, "attachment.txt"), "read-only attachment"),
      writeFile(path.join(docs, "guide.md"), "internal guide"),
      writeFile(path.join(siblingInputs, "sibling-secret.txt"), "must not be mounted"),
    ])
    const hostNamespace = await readlink("/proc/self/ns/net")
    try {
      const mounts = {
        sessionRoot: root,
        runRoot: root,
        workspace,
        inputs,
        artifacts,
        docs,
      }
      const result = await runCoenxSandboxCommand({
        mounts,
        cwd: "/workspace",
        timeoutMs: 10_000,
        command: [
          "set -eu",
          "test -r /workspace/source.cml",
          "test -r /inputs/attachment.txt",
          "test -r /docs/guide.md",
          "if touch /workspace/write-denied 2>/dev/null; then exit 21; fi",
          "if touch /inputs/write-denied 2>/dev/null; then exit 22; fi",
          "printf 'generated output' > /artifacts/output.bin",
          "test -s /artifacts/output.bin",
          "test ! -e /home",
          "test ! -e /inputs/sibling-secret.txt",
          "test ! -e /dev/disk",
          "test ! -s /proc/net/route",
          "printf 'private tmp' > /tmp/private.txt",
          "test -s /tmp/private.txt",
          "test $(df --output=size /artifacts | tail -n 1) -le 67108864",
          "test $(df --output=size /tmp | tail -n 1) -le 33554432",
          "test $(ulimit -v) -le 1048576",
          "test $(ulimit -t) -le 120",
          "test $(ulimit -n) -le 256",
          "test $(ulimit -f) -le 131072",
          "readlink /proc/self/ns/net",
        ].join("; "),
      })
      expect(result.exitCode, result.stderr).toBe(0)
      expect(result.timedOut).toBe(false)
      const sandboxNamespace = result.stdout.trim()
      expect(sandboxNamespace).not.toBe(hostNamespace.trim())
      expect(result.files.map((file) => file.relativePath)).toEqual(["output.bin"])
      expect(new TextDecoder().decode(result.files[0]?.bytes)).toBe("generated output")
      expect(await readdir(artifacts)).toEqual([])
      await expect(readdir(workspace).then((entries) => entries.includes("write-denied"))).resolves.toBe(false)
      expect(await readdir(inputs)).toEqual(["attachment.txt"])
      await expect(readFile(path.join(root, "private.txt"))).rejects.toMatchObject({ code: "ENOENT" })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test.skipIf(!bwrapAvailable)("startup probe confirms required namespace primitives", async () => {
    await probeCoenxSandbox()
  })
})
