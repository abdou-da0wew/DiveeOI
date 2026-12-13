import { promises as fs } from "node:fs"
import path from "node:path"

const RENDER_DIR = "renders"
const isBunFsPath = (value: string) => value === "/$bunfs" || value.startsWith("/$bunfs/") || value.includes("/$bunfs/")

export interface CoenxOutputDirectories {
  projectRoot: string
  outputDirectory: string
}

/**
 * Resolve Coenx output into the active real project worktree.
 * The returned output directory is session-owned and must stay within worktree.
 */
export async function resolveCoenxOutputDirectories(
  instanceDir: string,
  worktreeDir: string,
  prepare = true,
): Promise<CoenxOutputDirectories> {
  const directory = path.resolve(instanceDir)
  const worktree = path.resolve(worktreeDir)
  if (directory === "/" || worktree === "/" || isBunFsPath(directory) || isBunFsPath(worktree)) {
    throw new Error(
      "Coenx output requires a real project worktree. The active instance is virtual; open a project workspace and retry.",
    )
  }

  let root: string
  let workspace: string
  try {
    ;[root, workspace] = await Promise.all([fs.realpath(directory), fs.realpath(worktree)])
    await fs.access(root, 2)
  } catch {
    throw new Error("Coenx output directory is unavailable or not writable.")
  }

  const relative = path.relative(workspace, root)
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    throw new Error(
      "Coenx output directory resolves outside the active worktree; refusing to create an unservable artifact.",
    )
  }

  const requestedOutputDirectory = path.join(root, RENDER_DIR)
  if (prepare) await fs.mkdir(requestedOutputDirectory, { recursive: true })

  let outputDirectory: string
  try {
    outputDirectory = await fs.realpath(requestedOutputDirectory)
  } catch (error) {
    const missing = typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
    if (!prepare && missing) {
      // Permission prompts happen before the directory is created. The later
      // write path calls this resolver again with prepare=true.
      outputDirectory = requestedOutputDirectory
    } else {
      throw new Error("Coenx renders directory is unavailable.")
    }
  }

  const outputRelative = path.relative(root, outputDirectory)
  if (outputRelative === ".." || outputRelative.startsWith(".." + path.sep) || path.isAbsolute(outputRelative)) {
    throw new Error(
      "Coenx renders directory resolves outside the active project directory; refusing to write an unservable artifact.",
    )
  }

  return { projectRoot: root, outputDirectory }
}

/**
 * Resolve a Coenx QA/verification input inside the active project only.
 * Both lexical traversal and symlink escapes are rejected before media tools
 * receive a filesystem path.
 */
export async function resolveCoenxInputPath(
  instanceDir: string,
  worktreeDir: string,
  inputPath: string,
): Promise<string> {
  const directory = path.resolve(instanceDir)
  const worktree = path.resolve(worktreeDir)
  if (
    !inputPath.trim() ||
    directory === "/" ||
    worktree === "/" ||
    isBunFsPath(directory) ||
    isBunFsPath(worktree) ||
    isBunFsPath(inputPath)
  ) {
    throw new Error("Coenx input requires a real active project worktree and a non-empty project path.")
  }

  let root: string
  let workspace: string
  try {
    ;[root, workspace] = await Promise.all([fs.realpath(directory), fs.realpath(worktree)])
  } catch {
    throw new Error("Coenx input project directory is unavailable.")
  }

  const projectRelative = path.relative(workspace, root)
  if (projectRelative === ".." || projectRelative.startsWith(".." + path.sep) || path.isAbsolute(projectRelative)) {
    throw new Error("Coenx input project is outside the active worktree.")
  }

  if (path.win32.isAbsolute(inputPath) && !path.isAbsolute(inputPath)) {
    throw new Error("Coenx input path must use the active platform's path format.")
  }
  const requested = path.isAbsolute(inputPath) ? path.resolve(inputPath) : path.resolve(root, inputPath)
  const requestedRelative = path.relative(root, requested)
  if (
    requestedRelative === ".." ||
    requestedRelative.startsWith(".." + path.sep) ||
    path.isAbsolute(requestedRelative)
  ) {
    throw new Error("Coenx input path resolves outside the active project directory.")
  }

  let canonical: string
  try {
    canonical = await fs.realpath(requested)
  } catch {
    throw new Error("Coenx input file does not exist or cannot be resolved inside the active project.")
  }
  const canonicalRelative = path.relative(root, canonical)
  if (
    canonicalRelative === ".." ||
    canonicalRelative.startsWith(".." + path.sep) ||
    path.isAbsolute(canonicalRelative)
  ) {
    throw new Error("Coenx input symlink resolves outside the active project directory.")
  }

  const info = await fs.stat(canonical)
  if (!info.isFile()) throw new Error("Coenx input path is not a regular file.")
  return canonical
}
