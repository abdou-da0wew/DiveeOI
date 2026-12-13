import { createHash, randomUUID } from "node:crypto"
import { spawn } from "node:child_process"
import { chmod, lstat, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

export interface CoenxSandboxMounts {
  readonly sessionRoot: string
  readonly runRoot: string
  readonly workspace: string
  readonly inputs: string
  readonly artifacts: string
  readonly docs: string
}

export interface CreateMountsInput {
  readonly storageRoot: string
  readonly sessionID: string
  readonly workspace: string
  readonly docs: string
}

export interface SandboxOutputFile {
  readonly relativePath: string
  readonly bytes: Uint8Array
}

export interface RunSandboxInput {
  readonly mounts: CoenxSandboxMounts
  readonly command: string
  readonly cwd?: string
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
  readonly maxOutputBytes?: number
}

export interface SandboxResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly timedOut: boolean
  readonly outputTruncated: boolean
  readonly files: SandboxOutputFile[]
}

export class SandboxUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SandboxUnavailableError"
  }
}

export const MAX_SANDBOX_OUTPUT_BYTES = 64 * 1024 * 1024
export const MAX_SANDBOX_OUTPUT_FILES = 128

const VIRTUAL_ROOTS = ["/workspace", "/inputs", "/artifacts", "/docs"] as const
const DEFAULT_TIMEOUT_MS = 30_000
const MAX_TIMEOUT_MS = 120_000
const DEFAULT_MAX_OUTPUT_BYTES = 256 * 1024
const MAX_OUTPUT_TRANSFER_BYTES = MAX_SANDBOX_OUTPUT_BYTES + MAX_SANDBOX_OUTPUT_FILES * 4_128

function within(root: string, candidate: string) {
  const relative = path.relative(root, candidate)
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

export function normalizeCoenxVirtualPath(value: string): string {
  if (!value || value.includes("\0") || value.includes("\\") || !value.startsWith("/") || value.startsWith("//")) {
    throw new Error("Sandbox paths must be absolute POSIX virtual paths.")
  }
  const segments = value.slice(1).split("/")
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error("Sandbox paths cannot contain empty, dot, or parent segments.")
  }
  const normalized = `/${segments.join("/")}`
  if (!VIRTUAL_ROOTS.some((root) => normalized === root || normalized.startsWith(`${root}/`))) {
    throw new Error("Sandbox path is outside the approved virtual mounts.")
  }
  return normalized
}

export function normalizeCoenxSandboxCwd(value = "/workspace"): string {
  return normalizeCoenxVirtualPath(value)
}

async function requireRealDirectory(value: string, label: string): Promise<string> {
  if (!path.isAbsolute(value)) throw new Error(`${label} must be an absolute host path.`)
  const info = await lstat(value).catch(() => undefined)
  if (!info || info.isSymbolicLink() || !info.isDirectory()) {
    throw new Error(`${label} must be an existing, non-symlink directory.`)
  }
  const canonical = await realpath(value)
  if (canonical !== path.resolve(value)) {
    throw new Error(`${label} must already be canonical.`)
  }
  return canonical
}

const OWNER_FILE = ".owner"
const UNOWNED_RUN_RETENTION_MS = 5 * 60 * 1000

async function processStartIdentity(pid: number): Promise<string | undefined> {
  const contents = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => undefined)
  if (!contents) return undefined
  const closingParen = contents.lastIndexOf(")")
  if (closingParen < 0) return undefined
  const fields = contents
    .slice(closingParen + 2)
    .trim()
    .split(" ")
  return fields[19]
}

async function recoverSandboxSessionRoot(root: string, canonicalSession: string): Promise<void> {
  const entries = await readdir(canonicalSession, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    const candidate = path.join(canonicalSession, entry.name)
    const info = await lstat(candidate).catch(() => undefined)
    if (!info || info.isSymbolicLink() || !info.isDirectory()) continue
    const canonicalRun = await realpath(candidate)
    if (!within(canonicalSession, canonicalRun) || canonicalRun === canonicalSession) continue

    const ownerPath = path.join(canonicalRun, OWNER_FILE)
    const ownerInfo = await lstat(ownerPath).catch(() => undefined)
    let active = false
    if (ownerInfo?.isFile() && !ownerInfo.isSymbolicLink()) {
      const owner = await readFile(ownerPath, "utf8").catch(() => "")
      const [pidValue, startValue, extra] = owner.trim().split(":")
      const pid = Number(pidValue)
      const expectedStart = Number(startValue)
      if (!extra && Number.isSafeInteger(pid) && pid > 0 && Number.isSafeInteger(expectedStart) && expectedStart > 0) {
        const identity = await processStartIdentity(pid)
        active = identity !== undefined && Number(identity) === expectedStart
      }
    } else if (!ownerInfo && Date.now() - info.mtimeMs < UNOWNED_RUN_RETENTION_MS) {
      // A concurrent creator may have made its run directory but not its marker yet.
      continue
    }

    if (!active) await rm(canonicalRun, { recursive: true, force: true })
  }
}

export async function recoverCoenxSandboxSession(storageRoot: string, sessionID: string): Promise<void> {
  if (!sessionID.trim()) return
  const root = await realpath(storageRoot).catch(() => undefined)
  if (!root) return
  const sessionKey = createHash("sha256").update(sessionID).digest("hex")
  const sessionRoot = path.join(root, sessionKey)
  const sessionInfo = await lstat(sessionRoot).catch(() => undefined)
  if (!sessionInfo || sessionInfo.isSymbolicLink() || !sessionInfo.isDirectory()) return
  const canonicalSession = await realpath(sessionRoot)
  if (!within(root, canonicalSession) || canonicalSession === root) return
  await recoverSandboxSessionRoot(root, canonicalSession)
}

export async function recoverCoenxSandboxStorage(storageRoot: string): Promise<void> {
  const root = await realpath(storageRoot).catch(() => undefined)
  if (!root) return
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.length !== 64) continue
    if (![...entry.name].every((character) => "0123456789abcdef".includes(character))) continue
    const candidate = path.join(root, entry.name)
    const info = await lstat(candidate).catch(() => undefined)
    if (!info || info.isSymbolicLink() || !info.isDirectory()) continue
    const canonicalSession = await realpath(candidate)
    if (!within(root, canonicalSession) || canonicalSession === root) continue
    await recoverSandboxSessionRoot(root, canonicalSession)
  }
}

export async function createCoenxSandboxMounts(input: CreateMountsInput): Promise<CoenxSandboxMounts> {
  if (!input.sessionID.trim()) throw new Error("A session ID is required for sandbox mounts.")
  const storageRoot = path.resolve(input.storageRoot)
  await mkdir(storageRoot, { recursive: true, mode: 0o700 })
  const storageInfo = await lstat(storageRoot)
  if (storageInfo.isSymbolicLink() || !storageInfo.isDirectory()) {
    throw new Error("Sandbox storage root must be a real directory.")
  }
  await chmod(storageRoot, 0o700)
  const canonicalStorage = await realpath(storageRoot)
  if (canonicalStorage !== storageRoot) {
    throw new Error("Sandbox storage root cannot be reached through a symlinked path.")
  }
  const workspace = await requireRealDirectory(path.resolve(input.workspace), "Workspace mount")
  const docs = await requireRealDirectory(path.resolve(input.docs), "Docs mount")
  const sessionKey = createHash("sha256").update(input.sessionID).digest("hex")
  const sessionRoot = path.join(canonicalStorage, sessionKey)
  await mkdir(sessionRoot, { recursive: true, mode: 0o700 })
  const sessionInfo = await lstat(sessionRoot)
  if (sessionInfo.isSymbolicLink() || !sessionInfo.isDirectory()) {
    throw new Error("Session sandbox root is not a real directory.")
  }
  await chmod(sessionRoot, 0o700)
  await recoverCoenxSandboxSession(canonicalStorage, input.sessionID)
  const runRoot = path.join(sessionRoot, randomUUID())
  const inputs = path.join(runRoot, "inputs")
  const artifacts = path.join(runRoot, "artifacts")
  try {
    await mkdir(inputs, { recursive: true, mode: 0o700 })
    await mkdir(artifacts, { recursive: true, mode: 0o700 })
    const identity = await processStartIdentity(process.pid)
    if (!identity) throw new Error("Could not establish the sandbox supervisor process identity.")
    await writeFile(path.join(runRoot, OWNER_FILE), `${process.pid}:${identity}`, { flag: "wx", mode: 0o600 })
  } catch (error) {
    await rm(runRoot, { recursive: true, force: true })
    throw error
  }
  return { sessionRoot, runRoot, workspace, inputs, artifacts, docs }
}

export async function disposeCoenxSandboxRun(mounts: CoenxSandboxMounts): Promise<void> {
  const runRoot = await realpath(mounts.runRoot).catch(() => undefined)
  const sessionRoot = await realpath(mounts.sessionRoot).catch(() => undefined)
  if (!runRoot || !sessionRoot || !within(sessionRoot, runRoot) || runRoot === sessionRoot) return
  await rm(runRoot, { recursive: true, force: true })
}

export async function disposeCoenxSandboxSession(storageRoot: string, sessionID: string): Promise<void> {
  if (!sessionID.trim()) return
  const root = await realpath(storageRoot).catch(() => undefined)
  if (!root) return
  const sessionKey = createHash("sha256").update(sessionID).digest("hex")
  const target = path.join(root, sessionKey)
  const info = await lstat(target).catch(() => undefined)
  if (!info || info.isSymbolicLink() || !info.isDirectory()) return
  const canonical = await realpath(target)
  if (within(root, canonical) && canonical !== root) await rm(canonical, { recursive: true, force: true })
}

async function resolveTrustedExecutable(candidates: string[], label: string): Promise<string> {
  for (const candidate of candidates) {
    const resolved = await realpath(candidate).catch(() => undefined)
    if (!resolved) continue
    const info = await stat(resolved)
    if (
      !info.isFile() ||
      (info.mode & 0o022) !== 0 ||
      (info.mode & 0o111) === 0 ||
      (info.uid !== 0 && info.uid !== process.getuid?.())
    ) {
      continue
    }
    return resolved
  }
  throw new SandboxUnavailableError(
    `${label} is missing or is not a trusted executable. Host-shell fallback is disabled.`,
  )
}

async function resolveSandboxExecutables() {
  if (process.platform !== "linux") {
    throw new SandboxUnavailableError("Coenx command execution requires Linux Bubblewrap isolation.")
  }
  const [bubblewrap, prlimit] = await Promise.all([
    resolveTrustedExecutable(["/usr/bin/bwrap", "/bin/bwrap"], "Bubblewrap"),
    resolveTrustedExecutable(["/usr/bin/prlimit", "/bin/prlimit"], "prlimit"),
  ])
  return { bubblewrap, prlimit }
}

function quoteShell(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`
}

function exportArtifactsCommand(command: string) {
  return [
    "set +e",
    "(",
    "  exec 3>&-",
    `  /bin/bash --noprofile --norc -c ${quoteShell(command)}`,
    ")",
    "command_status=$?",
    "invalid=$(/usr/bin/find /artifacts \\( -type l -o \\( ! -type d ! -type f \\) \\) -print -quit)",
    'if [ -n "$invalid" ]; then printf "Sandbox output contains a symlink or special file.\\n" >&2; exit 74; fi',
    "/usr/bin/find /artifacts -type f -print0 | while IFS= read -r -d '' file; do",
    '  relative="${file#/artifacts/}"',
    '  size=$(/usr/bin/stat -c "%s" -- "$file") || exit 75',
    '  printf "%s\\0%s\\0" "$relative" "$size" >&3 || exit 76',
    '  /usr/bin/cat -- "$file" >&3 || exit 77',
    "done",
    "export_status=$?",
    'if [ "$export_status" -ne 0 ]; then exit "$export_status"; fi',
    'exit "$command_status"',
  ].join("\n")
}

export function decodeCoenxSandboxOutput(input: Uint8Array): SandboxOutputFile[] {
  const data = Buffer.from(input)
  const output: SandboxOutputFile[] = []
  const names = new Set<string>()
  let offset = 0
  let totalBytes = 0

  while (offset < data.byteLength) {
    const pathEnd = data.indexOf(0, offset)
    if (pathEnd < 0) throw new Error("Sandbox output transfer ended in a file path header.")
    const relativePath = data.toString("utf8", offset, pathEnd)
    const virtualPath = normalizeCoenxVirtualPath(`/artifacts/${relativePath}`)
    const canonicalRelativePath = virtualPath.slice("/artifacts/".length)
    if (Buffer.byteLength(relativePath, "utf8") > 4_096 || names.has(canonicalRelativePath)) {
      throw new Error("Sandbox output contains an overlong or duplicate file path.")
    }
    names.add(canonicalRelativePath)

    const sizeEnd = data.indexOf(0, pathEnd + 1)
    if (sizeEnd < 0) throw new Error("Sandbox output transfer ended in a file size header.")
    const sizeText = data.toString("ascii", pathEnd + 1, sizeEnd)
    if (!/^(0|[1-9][0-9]{0,9})$/.test(sizeText)) throw new Error("Sandbox output contains an invalid file size.")
    const size = Number(sizeText)
    if (
      !Number.isSafeInteger(size) ||
      size > MAX_SANDBOX_OUTPUT_BYTES ||
      totalBytes + size > MAX_SANDBOX_OUTPUT_BYTES
    ) {
      throw new Error("Sandbox output exceeds the 64 MiB import quota.")
    }
    if (output.length >= MAX_SANDBOX_OUTPUT_FILES) throw new Error("Sandbox output exceeds the 128-file limit.")
    const bodyStart = sizeEnd + 1
    const bodyEnd = bodyStart + size
    if (bodyEnd > data.byteLength) throw new Error("Sandbox output transfer ended inside a file payload.")
    output.push({ relativePath: canonicalRelativePath, bytes: new Uint8Array(data.subarray(bodyStart, bodyEnd)) })
    totalBytes += size
    offset = bodyEnd
  }

  return output
}

export function buildCoenxSandboxArgs(input: {
  readonly mounts: CoenxSandboxMounts
  readonly command: string
  readonly cwd?: string
}): string[] {
  if (!input.command.trim() || input.command.includes("\0") || Buffer.byteLength(input.command, "utf8") > 64 * 1024) {
    throw new Error("Sandbox command must be non-empty and no larger than 64 KiB.")
  }
  const cwd = normalizeCoenxSandboxCwd(input.cwd)
  const args = [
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
  ]
  for (const systemPath of ["/lib", "/lib64", "/etc"]) {
    args.push("--ro-bind-try", systemPath, systemPath)
  }
  args.push(
    "--ro-bind",
    input.mounts.workspace,
    "/workspace",
    "--ro-bind",
    input.mounts.inputs,
    "/inputs",
    "--dir",
    "/artifacts",
    "--size",
    String(MAX_SANDBOX_OUTPUT_BYTES),
    "--tmpfs",
    "/artifacts",
    "--ro-bind",
    input.mounts.docs,
    "/docs",
    "--size",
    "33554432",
    "--tmpfs",
    "/tmp",
    "--proc",
    "/proc",
    "--dev",
    "/dev",
    "--chdir",
    cwd,
    "--clearenv",
    "--setenv",
    "PATH",
    "/usr/local/bin:/usr/bin:/bin",
    "--setenv",
    "HOME",
    "/tmp",
    "--setenv",
    "TMPDIR",
    "/tmp",
    "--setenv",
    "LANG",
    "C.UTF-8",
    "--",
    "/bin/bash",
    "--noprofile",
    "--norc",
    "-c",
    exportArtifactsCommand(input.command),
  )
  return args
}

export async function runCoenxSandboxCommand(input: RunSandboxInput): Promise<SandboxResult> {
  const executables = await resolveSandboxExecutables()
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxOutputBytes = input.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error(`Sandbox timeout must be between 1000 and ${MAX_TIMEOUT_MS} milliseconds.`)
  }
  if (!Number.isInteger(maxOutputBytes) || maxOutputBytes < 1_024 || maxOutputBytes > 4 * 1024 * 1024) {
    throw new Error("Sandbox output limit must be between 1 KiB and 4 MiB.")
  }
  const args = buildCoenxSandboxArgs(input)
  const mounts = input.mounts
  await Promise.all([
    requireRealDirectory(mounts.workspace, "Workspace mount"),
    requireRealDirectory(mounts.inputs, "Inputs mount"),
    requireRealDirectory(mounts.artifacts, "Artifacts staging directory"),
    requireRealDirectory(mounts.docs, "Docs mount"),
  ])
  if (input.signal?.aborted) throw new Error("Sandbox command was cancelled before it started.")

  return await new Promise<SandboxResult>((resolve, reject) => {
    let stdout = ""
    let stderr = ""
    const transferChunks: Buffer[] = []
    let transferBytes = 0
    let transferExceeded = false
    let outputTruncated = false
    let timedOut = false
    let settled = false
    const limits = [
      "--as=1073741824",
      "--cpu=120",
      "--nofile=256",
      `--fsize=${MAX_SANDBOX_OUTPUT_BYTES}`,
      "--",
      executables.bubblewrap,
      ...args,
    ]
    const child = spawn(executables.prlimit, limits, {
      cwd: "/",
      env: { PATH: "/usr/bin:/bin", HOME: "/tmp", TMPDIR: "/tmp", LANG: "C.UTF-8" },
      detached: true,
      stdio: ["ignore", "pipe", "pipe", "pipe"],
    })
    const append = (current: string, chunk: Buffer) => {
      const next = current + chunk.toString("utf8")
      if (Buffer.byteLength(next, "utf8") <= maxOutputBytes) return next
      outputTruncated = true
      let clipped = next
      while (Buffer.byteLength(clipped, "utf8") > maxOutputBytes)
        clipped = clipped.slice(Math.max(1, Math.floor(clipped.length / 8)))
      return clipped
    }
    const stdoutStream = child.stdout
    const stderrStream = child.stderr
    const transfer = child.stdio[3]
    if (!stdoutStream || !stderrStream || !transfer || !("on" in transfer)) {
      child.kill("SIGKILL")
      reject(new SandboxUnavailableError("The sandbox output channels could not be created."))
      return
    }
    stdoutStream.on("data", (chunk: Buffer) => (stdout = append(stdout, chunk)))
    stderrStream.on("data", (chunk: Buffer) => (stderr = append(stderr, chunk)))
    transfer.on("data", (chunk: Buffer) => {
      transferBytes += chunk.byteLength
      if (transferBytes > MAX_OUTPUT_TRANSFER_BYTES) {
        transferExceeded = true
        if (child.pid) {
          try {
            process.kill(-child.pid, "SIGKILL")
          } catch {}
        }
        return
      }
      transferChunks.push(Buffer.from(chunk))
    })

    const kill = () => {
      if (child.pid) {
        try {
          process.kill(-child.pid, "SIGTERM")
          setTimeout(() => {
            try {
              process.kill(-child.pid!, "SIGKILL")
            } catch {}
          }, 1_500).unref()
        } catch {}
      } else {
        child.kill("SIGTERM")
      }
    }
    const timer = setTimeout(() => {
      timedOut = true
      kill()
    }, timeoutMs)
    const abort = () => kill()
    input.signal?.addEventListener("abort", abort, { once: true })
    child.once("error", (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      input.signal?.removeEventListener("abort", abort)
      reject(new SandboxUnavailableError(`Bubblewrap could not start: ${error.message}`))
    })
    child.once("close", (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      input.signal?.removeEventListener("abort", abort)
      if (transferExceeded) {
        reject(new Error("Sandbox artifact transfer exceeded its bounded output channel."))
        return
      }
      let files: SandboxOutputFile[] = []
      if (!timedOut) {
        try {
          files = decodeCoenxSandboxOutput(Buffer.concat(transferChunks, transferBytes))
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
          return
        }
      }
      resolve({ exitCode: code ?? -1, stdout, stderr, timedOut, outputTruncated, files })
    })
  })
}

export async function probeCoenxSandbox(): Promise<void> {
  const root = await import("node:fs/promises").then(({ mkdtemp }) =>
    mkdtemp(path.join(os.tmpdir(), "coenx-sandbox-probe-")),
  )
  const mounts: CoenxSandboxMounts = {
    sessionRoot: root,
    runRoot: root,
    workspace: root,
    inputs: root,
    artifacts: root,
    docs: root,
  }
  try {
    const result = await runCoenxSandboxCommand({
      mounts,
      command:
        "set -eu; test ! -e /home; test ! -e /dev/disk; test ! -s /proc/net/route; test -w /tmp; test -w /artifacts; test $(df --output=size /artifacts | tail -n 1) -le 67108864; test $(df --output=size /tmp | tail -n 1) -le 33554432; test $(ulimit -v) -le 1048576; test $(ulimit -t) -le 120; test $(ulimit -n) -le 256; test $(ulimit -f) -le 131072",
      timeoutMs: 5_000,
      maxOutputBytes: 4_096,
    })
    if (result.exitCode !== 0 || result.timedOut) {
      throw new SandboxUnavailableError("Bubblewrap namespace or mount probe failed. Host-shell fallback is disabled.")
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

export * as CoenxSandboxRuntime from "./coenx-sandbox-runtime"
