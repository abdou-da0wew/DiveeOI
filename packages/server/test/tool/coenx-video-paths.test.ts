import { describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { resolveCoenxInputPath, resolveCoenxOutputDirectories } from "../../src/tool/coenx-video-paths"

describe("Coenx output directories", () => {
  test("rejects a renders symlink that resolves outside the active project directory", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-output-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      const outside = path.join(temporaryRoot, "outside")
      await Promise.all([mkdir(project, { recursive: true }), mkdir(outside, { recursive: true })])
      await symlink(outside, path.join(project, "renders"), "dir")

      await expect(resolveCoenxOutputDirectories(project, worktree)).rejects.toThrow(
        "outside the active project directory",
      )
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("rejects a renders symlink to a sibling project inside the worktree", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-output-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      const siblingProject = path.join(worktree, "another-project")
      await Promise.all([mkdir(project, { recursive: true }), mkdir(siblingProject, { recursive: true })])
      await symlink(siblingProject, path.join(project, "renders"), "dir")

      await expect(resolveCoenxOutputDirectories(project, worktree)).rejects.toThrow(
        "outside the active project directory",
      )
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("resolves an in-worktree renders symlink to its canonical directory", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-output-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      const actualOutput = path.join(project, "generated")
      await mkdir(actualOutput, { recursive: true })
      await symlink(actualOutput, path.join(project, "renders"), "dir")

      const result = await resolveCoenxOutputDirectories(project, worktree)
      expect(result.outputDirectory).toBe(actualOutput)
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("does not create the renders directory during permission preflight", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-output-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      await mkdir(project, { recursive: true })

      const result = await resolveCoenxOutputDirectories(project, worktree, false)
      expect(result.outputDirectory).toBe(path.join(project, "renders"))
      await expect(import("node:fs/promises").then(({ lstat }) => lstat(result.outputDirectory))).rejects.toMatchObject(
        { code: "ENOENT" },
      )
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("returns a canonical output directory inside the worktree", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-output-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      await mkdir(project, { recursive: true })

      const result = await resolveCoenxOutputDirectories(project, worktree)
      expect(result.projectRoot).toBe(project)
      expect(result.outputDirectory).toBe(path.join(project, "renders"))
      expect(path.relative(worktree, result.outputDirectory).startsWith("..")).toBe(false)
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })
})

describe("Coenx input paths", () => {
  test("resolves project-relative and absolute files inside the active project", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-input-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      const file = path.join(project, "renders", "video.mp4")
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, "video")
      await expect(resolveCoenxInputPath(project, worktree, "renders/video.mp4")).resolves.toBe(file)
      await expect(resolveCoenxInputPath(project, worktree, file)).resolves.toBe(file)
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("rejects traversal and absolute paths outside the active project", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-input-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      const outside = path.join(temporaryRoot, "outside.mp4")
      await Promise.all([mkdir(project, { recursive: true }), writeFile(outside, "video")])
      await expect(resolveCoenxInputPath(project, worktree, "../outside.mp4")).rejects.toThrow("outside")
      await expect(resolveCoenxInputPath(project, worktree, outside)).rejects.toThrow("outside")
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("rejects symlinks that resolve outside the active project", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-input-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      const outside = path.join(temporaryRoot, "outside.mp4")
      await Promise.all([mkdir(project, { recursive: true }), writeFile(outside, "video")])
      await symlink(outside, path.join(project, "linked.mp4"), "file")
      await expect(resolveCoenxInputPath(project, worktree, "linked.mp4")).rejects.toThrow("symlink")
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })

  test("rejects virtual BunFS paths and missing files", async () => {
    const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-input-paths-"))
    try {
      const worktree = path.join(temporaryRoot, "worktree")
      const project = path.join(worktree, "project")
      await mkdir(project, { recursive: true })
      await expect(resolveCoenxInputPath(project, worktree, "/$bunfs/virtual/video.mp4")).rejects.toThrow(
        "real active project",
      )
      await expect(resolveCoenxInputPath(project, worktree, "renders/missing.mp4")).rejects.toThrow("does not exist")
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })
})
