import { chmod, lstat, mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import COENX_SANDBOX_DOCS from "./coenx-sandbox-docs.txt"

export async function prepareCoenxSandboxDocs(docsRoot: string): Promise<string> {
  if (!path.isAbsolute(docsRoot)) throw new Error("Coenx docs mount path must be absolute.")
  await mkdir(docsRoot, { recursive: true, mode: 0o700 })
  const rootInfo = await lstat(docsRoot)
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error("Coenx docs mount must be a real directory.")
  }

  const docsFile = path.join(docsRoot, "sandbox-reference.md")
  const fileInfo = await lstat(docsFile).catch(() => undefined)
  if (fileInfo && (fileInfo.isSymbolicLink() || !fileInfo.isFile())) {
    throw new Error("Coenx sandbox reference must be a regular non-symlink file.")
  }
  if (fileInfo) await chmod(docsFile, 0o600)
  await writeFile(docsFile, COENX_SANDBOX_DOCS, { mode: 0o600 })
  await chmod(docsFile, 0o400)
  return docsRoot
}
