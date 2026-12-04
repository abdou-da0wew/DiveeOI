import { Effect, Option, Stream } from "effect"
import os from "os"
import { createWriteStream } from "node:fs"
import * as Tool from "./tool"
import path from "path"
import { containsPath, type InstanceContext } from "../project/instance-context"
import { InstanceState } from "@/effect/instance-state"
import { lazy } from "@/util/lazy"
import type { Node } from "web-tree-sitter"

import { FSUtil } from "@diveeoi/db/fs-util"
import { useAdaptiveTargets } from "@diveeoi/db/adaptive"
import { fileURLToPath } from "url"
import { Config } from "@/config/config"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { Shell } from "@diveeoi/db/shell"
import { ShellID } from "./shell/id"

import * as Truncate from "./truncate"
import { Agent } from "@/agent/agent"
import { StreamLimiter } from "./stream-limiter"
import { Plugin } from "@/plugin"
import { ChildProcess } from "effect/unstable/process"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { ShellPrompt, type Parameters } from "./shell/prompt"
import { BashArity } from "@/permission/arity"
import { RemoteSession, type RemoteConfig } from "@/ssh-client"
import { makeSSHSpawner } from "@/ssh-client/ssh-spawner"

export { Parameters } from "./shell/prompt"

const MAX_METADATA_LENGTH = 30_000
const CWD = new Set(["cd", "chdir", "popd", "pushd", "push-location", "set-location"])
const FILES = new Set([
  ...CWD,
  "rm",
  "cp",
  "mv",
  "mkdir",
  "touch",
  "chmod",
  "chown",
  "cat",
  // Leave PowerShell aliases out for now. Common ones like cat/cp/mv/rm/mkdir
  // already hit the entries above, and alias normalization should happen in one
  // place later so we do not risk double-prompting.
  "get-content",
  "set-content",
  "add-content",
  "copy-item",
  "move-item",
  "remove-item",
  "new-item",
  "rename-item",
])
const CMD_FILES = new Set([
  "copy",
  "del",
  "dir",
  "erase",
  "md",
  "mkdir",
  "move",
  "rd",
  "ren",
  "rename",
  "rmdir",
  "type",
])
const FLAGS = new Set(["-destination", "-literalpath", "-path"])
const SWITCHES = new Set(["-confirm", "-debug", "-force", "-nonewline", "-recurse", "-verbose", "-whatif"])

type Part = {
  type: string
  text: string
}

type Scan = {
  dirs: Set<string>
  patterns: Set<string>
  always: Set<string>
}

type Chunk = {
  text: string
  size: number
}

const resolveWasm = (asset: string) => {
  if (asset.startsWith("file://")) return fileURLToPath(asset)
  if (asset.startsWith("/") || /^[a-z]:/i.test(asset)) return asset
  const url = new URL(asset, import.meta.url)
  return fileURLToPath(url)
}

function parts(node: Node) {
  const out: Part[] = []
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i)
    if (!child) continue
    if (child.type === "command_elements") {
      for (let j = 0; j < child.childCount; j++) {
        const item = child.child(j)
        if (!item || item.type === "command_argument_sep" || item.type === "redirection") continue
        out.push({ type: item.type, text: item.text })
      }
      continue
    }
    if (
      child.type !== "command_name" &&
      child.type !== "command_name_expr" &&
      child.type !== "word" &&
      child.type !== "string" &&
      child.type !== "raw_string" &&
      child.type !== "concatenation"
    ) {
      continue
    }
    out.push({ type: child.type, text: child.text })
  }
  return out
}

function source(node: Node) {
  return (node.parent?.type === "redirected_statement" ? node.parent.text : node.text).trim()
}

function commands(node: Node) {
  return node.descendantsOfType("command").filter((child): child is Node => Boolean(child))
}

function unquote(text: string) {
  if (text.length < 2) return text
  const first = text[0]
  const last = text[text.length - 1]
  if ((first === '"' || first === "'") && first === last) return text.slice(1, -1)
  return text
}

function home(text: string) {
  if (text === "~") return os.homedir()
  if (text.startsWith("~/") || text.startsWith("~\\")) return path.join(os.homedir(), text.slice(2))
  return text
}

function envValue(key: string) {
  if (process.platform !== "win32") return process.env[key]
  const name = Object.keys(process.env).find((item) => item.toLowerCase() === key.toLowerCase())
  return name ? process.env[name] : undefined
}

function auto(key: string, cwd: string, shell: string) {
  const name = key.toUpperCase()
  if (name === "HOME") return os.homedir()
  if (name === "PWD") return cwd
  if (name === "PSHOME") return path.dirname(shell)
}

function expand(text: string, cwd: string, shell: string) {
  const out = unquote(text)
    .replace(/\$\{env:([^}]+)\}/gi, (_, key: string) => envValue(key) || "")
    .replace(/\$env:([A-Za-z_][A-Za-z0-9_]*)/gi, (_, key: string) => envValue(key) || "")
    .replace(/\$(HOME|PWD|PSHOME)(?=$|[\\/])/gi, (_, key: string) => auto(key, cwd, shell) || "")
  return home(out)
}

function provider(text: string) {
  const match = text.match(/^([A-Za-z]+)::(.*)$/)
  if (match) {
    if (match[1].toLowerCase() !== "filesystem") return
    return match[2]
  }
  const prefix = text.match(/^([A-Za-z]+):(.*)$/)
  if (!prefix) return text
  if (prefix[1].length === 1) return text
  return
}

function dynamic(text: string, ps: boolean) {
  if (text.startsWith("(") || text.startsWith("@(")) return true
  if (text.includes("$(") || text.includes("${") || text.includes("`")) return true
  if (ps) return /\$(?!env:)/i.test(text)
  return text.includes("$")
}

function prefix(text: string) {
  const match = /[?*[]/.exec(text)
  if (!match) return text
  if (match.index === 0) return
  return text.slice(0, match.index)
}

function pathArgs(list: Part[], ps: boolean, cmd = false) {
  if (!ps) {
    return list
      .slice(1)
      .filter(
        (item) =>
          !item.text.startsWith("-") &&
          !(cmd && item.text.startsWith("/")) &&
          !(list[0]?.text === "chmod" && item.text.startsWith("+")),
      )
      .map((item) => item.text)
  }

  const out: string[] = []
  let want = false
  for (const item of list.slice(1)) {
    if (want) {
      out.push(item.text)
      want = false
      continue
    }
    if (item.type === "command_parameter") {
      const flag = item.text.toLowerCase()
      if (SWITCHES.has(flag)) continue
      want = FLAGS.has(flag)
      continue
    }
    out.push(item.text)
  }
  return out
}

function preview(text: string) {
  if (text.length <= MAX_METADATA_LENGTH) return text
  return "...\n\n" + text.slice(-MAX_METADATA_LENGTH)
}

function tail(text: string, maxLines: number, maxBytes: number) {
  const lines = text.split("\n")
  if (lines.length <= maxLines && Buffer.byteLength(text, "utf-8") <= maxBytes) {
    return {
      text,
      cut: false,
    }
  }

  const out: string[] = []
  let bytes = 0
  for (let i = lines.length - 1; i >= 0 && out.length < maxLines; i--) {
    const size = Buffer.byteLength(lines[i], "utf-8") + (out.length > 0 ? 1 : 0)
    if (bytes + size > maxBytes) {
      if (out.length === 0) {
        const buf = Buffer.from(lines[i], "utf-8")
        let start = buf.length - maxBytes
        if (start < 0) start = 0
        while (start < buf.length && (buf[start] & 0xc0) === 0x80) start++
        out.unshift(buf.subarray(start).toString("utf-8"))
      }
      break
    }
    out.unshift(lines[i])
    bytes += size
  }
  return {
    text: out.join("\n"),
    cut: true,
  }
}

const parse = Effect.fn("ShellTool.parse")(function* (command: string, ps: boolean) {
  const tree = yield* Effect.promise(() => parser().then((p) => (ps ? p.ps : p.bash).parse(command)))
  if (!tree) throw new Error("Failed to parse command")
  return tree
})

const ask = Effect.fn("ShellTool.ask")(function* (
  ctx: Tool.Context,
  scan: Scan,
  input: { command: string; description: string },
) {
  if (scan.dirs.size > 0) {
    const directories = Array.from(scan.dirs)
    const globs = directories.map((dir) => {
      if (process.platform === "win32") return FSUtil.normalizePathPattern(path.join(dir, "*"))
      return path.join(dir, "*")
    })
    yield* ctx.ask({
      permission: "external_directory",
      patterns: globs,
      always: globs,
      metadata: {
        command: input.command,
        description: input.description,
        directories,
        patterns: globs,
      },
    })
  }

  if (scan.patterns.size === 0) return
  yield* ctx.ask({
    permission: ShellID.ToolID,
    patterns: Array.from(scan.patterns),
    always: Array.from(scan.always),
    metadata: {
      command: input.command,
      description: input.description,
    },
  })
})

function cmd(shell: string, command: string, cwd: string, env: NodeJS.ProcessEnv) {
  if (process.platform === "win32" && Shell.ps(shell)) {
    return ChildProcess.make(shell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command], {
      cwd,
      env,
      stdin: "ignore",
      detached: false,
    })
  }

  return ChildProcess.make(command, [], {
    shell,
    cwd,
    env,
    stdin: "ignore",
    detached: false,
  })
}
const parser = lazy(async () => {
  const { Parser, Language } = await import("web-tree-sitter")
  const { default: treeWasm } = await import("web-tree-sitter/tree-sitter.wasm" as string, {
    with: { type: "wasm" },
  })
  const treePath = resolveWasm(treeWasm)
  await Parser.init({
    locateFile() {
      return treePath
    },
  })
  const { default: bashWasm } = await import("tree-sitter-bash/tree-sitter-bash.wasm" as string, {
    with: { type: "wasm" },
  })
  const { default: psWasm } = await import("tree-sitter-powershell/tree-sitter-powershell.wasm" as string, {
    with: { type: "wasm" },
  })
  const bashPath = resolveWasm(bashWasm)
  const psPath = resolveWasm(psWasm)
  const [bashLanguage, psLanguage] = await Promise.all([Language.load(bashPath), Language.load(psPath)])
  const bash = new Parser()
  bash.setLanguage(bashLanguage)
  const ps = new Parser()
  ps.setLanguage(psLanguage)
  return { bash, ps }
})

export const ShellTool = Tool.define(
  ShellID.ToolID,
  Effect.gen(function* () {
    const config = yield* Config.Service
    const spawner = yield* ChildProcessSpawner
    const remoteSession = Option.getOrUndefined(yield* Effect.serviceOption(RemoteSession.Service))
    const fs = yield* FSUtil.Service
    const trunc = yield* Truncate.Service
    const agents = yield* Agent.Service
    const plugin = yield* Plugin.Service
    const flags = yield* RuntimeFlags.Service
    const defaultTimeoutMs = flags.bashDefaultTimeoutMs ?? 2 * 60 * 1000
    // Metadata flush cadence is tier-tuned: bounded DB writes per second instead
    // of one per stdout chunk (the dominant cost of verbose commands — a real
    // terminal renders, we used to persist; see draft-10 P10).
    const flushMs = yield* useAdaptiveTargets((targets) => Effect.succeed(targets.shellMetadataFlushMs))

    const cygpath = Effect.fn("ShellTool.cygpath")(function* (shell: string, text: string) {
      const lines = yield* spawner
        .lines(ChildProcess.make(shell, ["-lc", 'cygpath -w -- "$1"', "_", text]))
        .pipe(Effect.catch(() => Effect.succeed([] as string[])))
      const file = lines[0]?.trim()
      if (!file) return
      return FSUtil.normalizePath(file)
    })

    const resolvePath = Effect.fn("ShellTool.resolvePath")(function* (text: string, root: string, shell: string) {
      if (process.platform === "win32") {
        if (Shell.posix(shell) && text.startsWith("/") && FSUtil.windowsPath(text) === text) {
          const file = yield* cygpath(shell, text)
          if (file) return file
        }
        return FSUtil.normalizePath(path.resolve(root, FSUtil.windowsPath(text)))
      }
      return path.resolve(root, text)
    })

    const argPath = Effect.fn("ShellTool.argPath")(function* (arg: string, cwd: string, ps: boolean, shell: string) {
      const text = ps ? expand(arg, cwd, shell) : home(unquote(arg))
      const file = text && prefix(text)
      if (!file || dynamic(file, ps)) return
      const next = ps ? provider(file) : file
      if (!next) return
      return yield* resolvePath(next, cwd, shell)
    })

    const collect = Effect.fn("ShellTool.collect")(function* (
      root: Node,
      cwd: string,
      ps: boolean,
      shell: string,
      instance: InstanceContext,
    ) {
      const scan: Scan = {
        dirs: new Set<string>(),
        patterns: new Set<string>(),
        always: new Set<string>(),
      }
      const shellKind = ShellID.toKind(Shell.name(shell))

      for (const node of commands(root)) {
        const command = parts(node)
        const tokens = command.map((item) => item.text)
        const cmd = ps || shellKind === "cmd" ? tokens[0]?.toLowerCase() : tokens[0]

        if (cmd && (FILES.has(cmd) || (shellKind === "cmd" && CMD_FILES.has(cmd)))) {
          for (const arg of pathArgs(command, ps, shellKind === "cmd")) {
            const resolved = yield* argPath(arg, cwd, ps, shell)
            yield* Effect.logInfo("resolved path", { arg, resolved })
            if (!resolved || containsPath(resolved, instance)) continue
            const dir = (yield* fs.isDir(resolved)) ? resolved : path.dirname(resolved)
            scan.dirs.add(dir)
          }
        }

        if (tokens.length && (!cmd || !CWD.has(cmd))) {
          scan.patterns.add(source(node))
          scan.always.add(BashArity.prefix(tokens).join(" ") + " *")
        }
      }

      return scan
    })

    const shellEnv = Effect.fn("ShellTool.shellEnv")(function* (ctx: Tool.Context, cwd: string) {
      const extra = yield* plugin.trigger(
        "shell.env",
        { cwd, sessionID: ctx.sessionID, callID: ctx.callID },
        { env: {} },
      )
      return {
        ...process.env,
        ...extra.env,
      }
    })

    const run = Effect.fn("ShellTool.run")(function* (
      input: {
        shell: string
        command: string
        cwd: string
        env: NodeJS.ProcessEnv
        timeout: number
        description: string
        remote?: RemoteConfig
      },
      ctx: Tool.Context,
    ) {
      const limits = yield* trunc.limits()
      const cfg = yield* config.get()
      const burstCfg = cfg.tool?.burst

      // P11: detect privileged commands and wire elevation when configured.
      // When shell_elevation.mode is 'off' (default), privileged commands
      // fail with permission-denied — log the hint. When mode is 'ask' or
      // 'allow', the askpass helper is written + SUDO_ASKPASS is set + the
      // command is prefixed with `sudo -A -p ''`. The password file is
      // cleaned up in a finalizer.
      const elevationCfg = (cfg as any).shell_elevation
      const elevationMode = elevationCfg?.mode ?? "off"
      const needsElevation = /^\s*(sudo|systemctl|apt|apt-get|pkill|killall|service|chmod|chown)\b/i.test(input.command)
      let elevationCleanup: string[] = []
      let elevatedCommand = input.command
      let elevatedEnv = input.env

      if (needsElevation && elevationMode === "off" && process.getuid?.() !== 0) {
        yield* Effect.logWarning("shell.elevation.off", {
          command: input.command.slice(0, 200),
          hint: "shell_elevation.mode is 'off' — privileged commands will fail with permission-denied. Set shell_elevation.mode to 'ask' or 'allow' in config to enable elevation.",
        })
      } else if (needsElevation && elevationMode !== "off" && process.getuid?.() !== 0) {
        // Full askpass path: write the password to a 0600 tmpfs file,
        // generate the helper script, set SUDO_ASKPASS, prefix the command
        // with `sudo -A -p ''`. The password comes from:
        //   1. The credential store (shell_elevation.sudo_password_credential)
        //   2. An env var DIVEEOI_SUDO_PASSWORD (last resort)
        // The password is NEVER logged or persisted to disk beyond the
        // tmpfs file, which is deleted in the finalizer.
        const sudoPassword = process.env.DIVEEOI_SUDO_PASSWORD
        if (sudoPassword) {
          const elevation = yield* Effect.promise(async () => {
            const { askpassPaths, askpassScript } = await import("./shell/elevation")
            const fs = await import("node:fs")
            const os = await import("node:os")
            const pathMod = await import("node:path")
            const tmpBase = process.platform === "linux" && fs.existsSync("/dev/shm") ? "/dev/shm" : os.tmpdir()
            const id = `diveeoi-askpass-${process.pid}-${Date.now()}`
            const passwordPath = pathMod.join(tmpBase, `${id}.pw`)
            const helperPath = pathMod.join(tmpBase, `${id}.sh`)
            return { askpassScript, askpassPaths, passwordPath, helperPath, fs, pathMod }
          })
          try {
            elevation.fs.writeFileSync(elevation.passwordPath, sudoPassword, { mode: 0o600 })
            elevation.fs.writeFileSync(elevation.helperPath, elevation.askpassScript(elevation.passwordPath), {
              mode: 0o700,
            })
            elevationCleanup = [elevation.helperPath, elevation.passwordPath]
            elevatedCommand = `sudo -A -p '' ${input.command}`
            elevatedEnv = { ...input.env, SUDO_ASKPASS: elevation.helperPath }
            yield* Effect.logInfo("shell.elevation.active", {
              command: input.command.slice(0, 200),
              mode: elevationMode,
            })
          } catch (err) {
            yield* Effect.logWarning("shell.elevation.setupFailed", { error: String(err) })
          }
        }
      }

      const keep = limits.maxBytes * 2
      const list: Chunk[] = []
      let used = 0
      let total = 0
      let dirty = false
      let lastFlushAt = 0
      let file = ""
      let sink: ReturnType<typeof createWriteStream> | undefined
      let cut = false
      let expired = false
      let aborted = false
      const limiter = new StreamLimiter({
        maxBytesPerSecond: burstCfg?.max_bytes_per_second ?? (input.timeout > 30000 ? 2 * 1024 * 1024 : 1024 * 1024),
        maxBurstBytes: burstCfg?.max_burst_bytes ?? limits.maxBytes * 2,
        windowMs: burstCfg?.window_ms ?? 1000,
        strategy: burstCfg?.strategy ?? "truncate",
        action: burstCfg?.action ?? "truncate",
      })

      // The live preview is rebuilt from the ring tail at flush time — no running
      // string concatenation per chunk, and ctx.metadata fires at most once per
      // flushMs (plus forced flushes on spill/abort/completion).
      const previewFromRing = () => {
        const parts: string[] = []
        let bytes = 0
        for (let i = list.length - 1; i >= 0; i--) {
          const text = list[i]!.text
          parts.push(text)
          bytes += Buffer.byteLength(text, "utf-8")
          if (bytes >= MAX_METADATA_LENGTH) break
        }
        return preview(parts.reverse().join(""))
      }
      // Leading-edge throttle alone drops the tail: a command that finishes printing and then
      // blocks (sleep, a prompt, a network read) leaves `dirty` set with no further chunk to
      // trip the check, so the last output never reaches the UI. A pending trailing timer
      // guarantees the preview converges on the ring tail.
      let pendingFlush: ReturnType<typeof setTimeout> | undefined
      const flushMetadata = (force = false) => {
        if (!dirty && !force) return Effect.void
        if (pendingFlush) {
          if (!force) return Effect.void
          clearTimeout(pendingFlush)
          pendingFlush = undefined
        }
        if (!force && Date.now() - lastFlushAt < flushMs) {
          if (!pendingFlush) {
            pendingFlush = setTimeout(
              () => {
                pendingFlush = undefined
                void Effect.runPromise(flushMetadata()).catch(() => {})
              },
              flushMs - (Date.now() - lastFlushAt),
            )
          }
          return Effect.void
        }
        dirty = false
        lastFlushAt = Date.now()
        return ctx.metadata({
          metadata: {
            output: previewFromRing(),
            description: input.description,
          },
        })
      }

      const closeSink = Effect.fnUntraced(function* () {
        if (pendingFlush) {
          clearTimeout(pendingFlush)
          pendingFlush = undefined
        }
        const stream = sink
        if (!stream) return
        sink = undefined
        if (stream.destroyed || stream.closed) return
        yield* Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              let settled = false
              const done = () => {
                if (settled) return
                settled = true
                stream.off("close", done)
                stream.off("error", done)
                stream.off("finish", done)
                resolve()
              }
              stream.once("close", done)
              stream.once("error", done)
              stream.once("finish", done)
              stream.end(done)
            }),
        ).pipe(Effect.catch(() => Effect.void))
      })

      yield* ctx.metadata({
        metadata: {
          output: "",
          description: input.description,
        },
      })

      const code: number | null = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* Effect.addFinalizer(closeSink)
          // P11: use elevatedCommand/elevatedEnv when elevation was set up.
          // The askpass files are cleaned up via the finalizer below.
          const activeSpawner = input.remote
            ? remoteSession
              ? makeSSHSpawner(yield* remoteSession.acquire(input.remote))
              : yield* Effect.fail(new Error("Remote SSH service is unavailable in this runtime"))
            : spawner
          const handle = yield* activeSpawner.spawn(cmd(input.shell, elevatedCommand, input.cwd, elevatedEnv))
          // P11: clean up the askpass password file + helper script
          if (elevationCleanup.length > 0) {
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                elevationCleanup.forEach((f) => {
                  try {
                    require("node:fs").unlinkSync(f)
                  } catch {}
                })
              }),
            )
          }

          yield* Effect.forkScoped(
            Stream.runForEach(Stream.decodeText(handle.all), (chunk) => {
              const size = Buffer.byteLength(chunk, "utf-8")
              const burstAction = limiter.check(size)
              if (burstAction === "abort") {
                aborted = true
                return handle.kill({ forceKillAfter: "1 seconds" }).pipe(
                  Effect.catch(() => Effect.void),
                  Effect.andThen(flushMetadata(true)),
                )
              }
              if (burstAction === "truncate" && !cut) {
                cut = true
              }
              list.push({ text: chunk, size })
              used += size
              total += size
              while (used > keep && list.length > 1) {
                const item = list.shift()
                if (!item) break
                used -= item.size
                cut = true
              }

              if (file) {
                sink?.write(chunk)
                // The ring above already absorbed the chunk; keep republishing the preview
                // after the spill too. Returning without marking dirty here freezes the
                // running metadata at whatever the forced spill flush happened to capture.
                dirty = true
                return flushMetadata()
              }
              if (total > limits.maxBytes) {
                // Spill: the ring still holds the entire output (maxBytes < keep),
                // so drain it to the truncation file and append from here on.
                return trunc.write(list.map((item) => item.text).join("")).pipe(
                  Effect.andThen((next) =>
                    Effect.sync(() => {
                      file = next
                      cut = true
                      sink = createWriteStream(next, { flags: "a" })
                    }),
                  ),
                  Effect.andThen(flushMetadata(true)),
                )
              }

              dirty = true
              return flushMetadata()
            }),
          )

          const abort = Effect.callback<void>((resume) => {
            if (ctx.abort.aborted) return resume(Effect.void)
            const handler = () => resume(Effect.void)
            ctx.abort.addEventListener("abort", handler, { once: true })
            return Effect.sync(() => ctx.abort.removeEventListener("abort", handler))
          })

          const timeout = Effect.sleep(`${input.timeout + 100} millis`)

          const exit = yield* Effect.raceAll([
            handle.exitCode.pipe(Effect.map((code) => ({ kind: "exit" as const, code }))),
            abort.pipe(Effect.map(() => ({ kind: "abort" as const, code: null }))),
            timeout.pipe(Effect.map(() => ({ kind: "timeout" as const, code: null }))),
          ])

          if (exit.kind === "abort") {
            aborted = true
            yield* handle.kill({ forceKillAfter: "3 seconds" }).pipe(Effect.orDie)
          }
          if (exit.kind === "timeout") {
            expired = true
            yield* handle.kill({ forceKillAfter: "3 seconds" }).pipe(Effect.orDie)
          }

          return exit.kind === "exit" ? exit.code : null
        }),
      ).pipe(Effect.orDie)

      const meta: string[] = []
      if (expired) {
        meta.push(
          `shell tool terminated command after exceeding timeout ${input.timeout} ms. If this command is expected to take longer and is not waiting for interactive input, retry with a larger timeout value in milliseconds.`,
        )
      }
      if (aborted) meta.push("User aborted the command")
      const stats = limiter.getStats()
      if (stats.total > 0) {
        meta.push(
          `Output rate: ${(stats.rate / 1024).toFixed(1)} KB/s, Total: ${(stats.total / 1024 / 1024).toFixed(1)} MB`,
        )
      }
      const raw = list.map((item) => item.text).join("")
      const end = tail(raw, limits.maxLines, limits.maxBytes)
      if (end.cut) cut = true
      if (!file && end.cut) {
        file = yield* trunc.write(raw)
      }

      // What actually bound: bytes when the raw payload exceeded the byte cap
      // (tail stops adding lines once bytes overflow), otherwise line count.
      const rawBytes = Buffer.byteLength(raw, "utf-8")
      const outBytes = Buffer.byteLength(end.text, "utf-8")
      const removedBytes = Math.max(0, rawBytes - outBytes)
      const removedLines = Math.max(0, raw.split("\n").length - (end.text === "" ? 0 : end.text.split("\n").length))
      const hitBytes = rawBytes > limits.maxBytes
      const removed = hitBytes ? removedBytes : removedLines
      const unit = hitBytes ? "bytes" : "lines"

      let output = end.text
      if (!output) output = "(no output)"

      if (cut && file) {
        const agentInfo = yield* agents.get(ctx.agent).pipe(Effect.catch(() => Effect.succeed(undefined)))
        output = `...output truncated...\n\n${Truncate.accessHint(file, removed, unit, agentInfo)}\n\n` + output
      }

      if (meta.length > 0) {
        output += "\n\n<shell_metadata>\n" + meta.join("\n") + "\n</shell_metadata>"
      }
      return {
        title: input.description,
        metadata: {
          output: previewFromRing() || preview(output),
          exit: code,
          description: input.description,
          truncated: cut,
          ...(cut && file ? { outputPath: file } : {}),
        },
        output,
      }
    })

    return () =>
      Effect.gen(function* () {
        const cfg = yield* config.get()
        const shell = Shell.acceptable(cfg.shell)
        const name = Shell.name(shell)
        const limits = yield* trunc.limits()
        const prompt = ShellPrompt.render(name, process.platform, limits, defaultTimeoutMs)
        yield* Effect.logInfo("shell tool using shell", { shell })

        return {
          description: prompt.description,
          parameters: prompt.parameters,
          execute: (params: Parameters, ctx: Tool.Context) =>
            Effect.gen(function* () {
              // Empty-session guard: no instance context yet → fall back to process.cwd().
              const resolvedCtxShell = yield* InstanceState.context.pipe(Effect.either)
              const instanceCtx = resolvedCtxShell._tag === 'Right' ? resolvedCtxShell.right : { directory: process.cwd() }
              const executionContext =
                params.ctx_local === true && instanceCtx.remote
                  ? {
                      ...instanceCtx,
                      directory: instanceCtx.localDirectory ?? process.cwd(),
                      worktree: instanceCtx.localDirectory ?? process.cwd(),
                      remote: undefined,
                    }
                  : instanceCtx
              const cwd = params.workdir
                ? yield* resolvePath(params.workdir, executionContext.directory, shell)
                : executionContext.directory
              if (params.timeout !== undefined && params.timeout < 0) {
                throw new Error(`Invalid timeout value: ${params.timeout}. Timeout must be a positive number.`)
              }
              const timeout = params.timeout ?? defaultTimeoutMs
              const ps = Shell.ps(shell)
              yield* Effect.scoped(
                Effect.gen(function* () {
                  const tree = yield* Effect.acquireRelease(parse(params.command, ps), (tree) =>
                    Effect.sync(() => tree.delete()),
                  )
                  const scan = yield* collect(tree.rootNode, cwd, ps, shell, executionContext)
                  if (!containsPath(cwd, executionContext)) scan.dirs.add(cwd)
                  yield* ask(ctx, scan, params)
                }),
              )

              return yield* run(
                {
                  shell,
                  command: params.command,
                  cwd,
                  env: yield* shellEnv(ctx, cwd),
                  timeout,
                  description: params.description,
                  remote: executionContext.remote,
                },
                ctx,
              )
            }),
        }
      })
  }),
)
