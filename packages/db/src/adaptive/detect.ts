// packages/db/src/adaptive/detect.ts
import { Effect } from "effect"
import { availableParallelism, freemem, totalmem } from "node:os"
import { readFile, readdir, realpath } from "node:fs/promises"
import path from "node:path"
import { spawn } from "node:child_process"
import { cgroupMemoryBudget, hierarchyDirectories, minimumFinite, parseCgroupCpuQuota } from "./cgroup"

export type Platform = "windows" | "darwin" | "linux"

export interface SystemResources {
  totalMemoryMB: number
  availableMemoryMB: number // MemAvailable on Linux, physmem - wired on macOS, os.freemem elsewhere
  cpuCores: number
  platform: Platform
  storageHint: "hdd" | "ssd" | "unknown"
}

const mapPlatform = (platform: NodeJS.Platform): Platform => {
  if (platform === "win32") return "windows"
  if (platform === "darwin") return "darwin"
  return "linux"
}

const parseMemInfo = (content: string): Pick<SystemResources, "totalMemoryMB" | "availableMemoryMB"> => {
  const entries = new Map<string, number>()
  for (const line of content.split("\n")) {
    const [key, raw] = line.split(":")
    if (!key) continue
    const value = parseInt(raw ?? "", 10)
    entries.set(key, Number.isNaN(value) ? 0 : value)
  }
  const totalKB = entries.get("MemTotal") ?? 0
  const availableKB = entries.get("MemAvailable") ?? entries.get("MemFree") ?? 0
  return {
    totalMemoryMB: Math.round(totalKB / 1024),
    availableMemoryMB: Math.round(availableKB / 1024),
  }
}

const readOptionalText = async (file: string): Promise<string | undefined> => {
  try {
    return await readFile(file, "utf8")
  } catch {
    return undefined
  }
}

const cgroupDirectories = async (controller?: string): Promise<string[]> => {
  const content = await readOptionalText("/proc/self/cgroup")
  const roots = new Set<string>()
  let groupPath: string | undefined
  if (controller) {
    const line = content?.split("\n").find((entry) => {
      const [, controllers] = entry.split(":")
      return controllers?.split(",").includes(controller)
    })
    groupPath = line?.split(":")[2]
    roots.add(`/sys/fs/cgroup/${controller}`)
    // Debian/Ubuntu commonly mount the v1 CPU controllers together.
    if (controller === "cpu") roots.add("/sys/fs/cgroup/cpu,cpuacct")
    roots.add("/sys/fs/cgroup")
  } else {
    const line = content?.split("\n").find((entry) => entry.startsWith("0::"))
    groupPath = line?.slice(3)
    roots.add("/sys/fs/cgroup")
  }

  const paths = new Set<string>()
  for (const root of roots) {
    for (const directory of hierarchyDirectories(root, groupPath)) paths.add(directory)
  }
  return [...paths]
}

const readCgroupMemory = async (directories: string[], limitName: string, usageName: string) => {
  const samples = await Promise.all(
    directories.map(async (directory) => {
      const [limit, usage] = await Promise.all([
        readOptionalText(`${directory}/${limitName}`),
        readOptionalText(`${directory}/${usageName}`),
      ])
      return { limit, usage }
    }),
  )
  return cgroupMemoryBudget(samples)
}

const readCgroupCpuQuota = async (
  directories: string[],
  quotaName: string,
  periodName?: string,
): Promise<number | undefined> => {
  const quotas = await Promise.all(
    directories.map(async (directory) => {
      if (!periodName) {
        const raw = await readOptionalText(`${directory}/${quotaName}`)
        return parseCgroupCpuQuota(raw)
      }
      const [quota, period] = await Promise.all([
        readOptionalText(`${directory}/${quotaName}`),
        readOptionalText(`${directory}/${periodName}`),
      ])
      return parseCgroupCpuQuota(quota, period)
    }),
  )
  return minimumFinite(quotas)
}

const readLinuxCgroupLimits = async (): Promise<{
  memoryLimitBytes?: number
  memoryAvailableBytes?: number
  cpuQuotaCores?: number
}> => {
  const unified = await cgroupDirectories()
  let memory = await readCgroupMemory(unified, "memory.max", "memory.current")
  let cpuQuotaCores = await readCgroupCpuQuota(unified, "cpu.max")

  if (!memory.limitBytes) {
    const legacyMemory = await cgroupDirectories("memory")
    memory = await readCgroupMemory(legacyMemory, "memory.limit_in_bytes", "memory.usage_in_bytes")
  }
  if (!cpuQuotaCores) {
    const legacyCpu = await cgroupDirectories("cpu")
    cpuQuotaCores = await readCgroupCpuQuota(legacyCpu, "cpu.cfs_quota_us", "cpu.cfs_period_us")
  }

  return {
    memoryLimitBytes: memory.limitBytes,
    memoryAvailableBytes: memory.availableBytes,
    cpuQuotaCores,
  }
}

const parseVmStatPages = (output: string, key: string): number => {
  const match = output.match(new RegExp(`${key}:\\s*(\\d+)`))
  if (!match) return 0
  const value = parseInt(match[1] ?? "", 10)
  return Number.isNaN(value) ? 0 : value
}

const runCommand = (command: string, args: readonly string[]): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args)
    let stdout = ""
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) resolve(stdout)
      else reject(new Error(`${command} exited with code ${code}`))
    })
  })

const readMemInfo: Effect.Effect<string, Error, never> = Effect.tryPromise({
  try: () => readFile("/proc/meminfo", "utf8"),
  catch: (cause) => new Error("Failed to read /proc/meminfo", { cause }),
})

const readMemSize: Effect.Effect<string, Error, never> = Effect.tryPromise({
  try: () => runCommand("sysctl", ["-n", "hw.memsize"]),
  catch: (cause) => new Error("Failed to read hw.memsize", { cause }),
})

const readVmStat: Effect.Effect<string, Error, never> = Effect.tryPromise({
  try: () => runCommand("vm_stat", []),
  catch: (cause) => new Error("Failed to read vm_stat", { cause }),
})

export interface SysfsStorageReader {
  readText: (file: string) => Promise<string>
  readEntries: (directory: string) => Promise<string[]>
  realpath: (file: string) => Promise<string>
}

const defaultSysfsReader: SysfsStorageReader = {
  readText: (file) => readFile(file, "utf8"),
  readEntries: async (directory) => (await readdir(directory)).map(String),
  realpath,
}

/**
 * Resolve Linux block devices through sysfs, including partition parents and
 * device-mapper slaves. Stripping trailing digits is not correct for NVMe,
 * MMC, or dm devices.
 */
export async function resolveBlockDeviceStorageHint(
  device: string,
  sysRoot = "/sys",
  reader: SysfsStorageReader = defaultSysfsReader,
): Promise<"hdd" | "ssd" | undefined> {
  const visited = new Set<string>()
  const sysRootPath = path.resolve(sysRoot)

  const visit = async (deviceName: string): Promise<"hdd" | "ssd" | undefined> => {
    if (!deviceName || visited.has(deviceName)) return undefined
    visited.add(deviceName)
    const classPath = path.join(sysRootPath, "class", "block", deviceName)
    let resolved: string
    try {
      resolved = await reader.realpath(classPath)
    } catch {
      return undefined
    }
    if (resolved !== sysRootPath && !resolved.startsWith(sysRootPath + path.sep)) return undefined

    let slaves: string[] = []
    try {
      slaves = await reader.readEntries(path.join(resolved, "slaves"))
    } catch {
      // Ordinary block devices do not expose slaves.
    }
    if (slaves.length > 0) {
      const hints = await Promise.all(slaves.map(visit))
      if (hints.includes("hdd")) return "hdd"
      if (hints.length > 0 && hints.every((hint) => hint === "ssd")) return "ssd"
      return undefined
    }

    // A partition has no queue/rotational of its own. Walk its sysfs parents
    // until the whole-disk queue is found.
    for (let current = resolved; current.startsWith(sysRootPath); current = path.dirname(current)) {
      try {
        const value = (await reader.readText(path.join(current, "queue", "rotational"))).trim()
        if (value === "1") return "hdd"
        if (value === "0") return "ssd"
      } catch {
        // Continue towards the whole-disk parent.
      }
      if (current === sysRootPath) break
    }
    return undefined
  }

  let deviceName = path.basename(device.replace(/^\/dev\//, ""))
  if (device.startsWith("/dev/")) {
    try {
      deviceName = path.basename(await reader.realpath(device))
    } catch {
      // Try the device name directly in sysfs.
    }
  }
  return visit(deviceName)
}

const readRootRotational: Effect.Effect<"hdd" | "ssd" | undefined, never, never> = Effect.gen(function* () {
  const mounts = yield* Effect.tryPromise({
    try: () => readFile("/proc/mounts", "utf8"),
    catch: () => new Error("no /proc/mounts"),
  }).pipe(Effect.orElseSucceed(() => ""))
  const line = mounts.split("\n").find((entry) => {
    const fields = entry.split(/\s+/)
    return fields[1] === "/" && fields[0].startsWith("/dev/")
  })
  const device = line?.split(/\s+/)[0] ?? ""
  if (!device) return undefined
  return yield* Effect.promise(() => resolveBlockDeviceStorageHint(device))
})

const detectInternal = Effect.fn("Adaptive.detect")(function* () {
  const platform = mapPlatform(process.platform)
  const storage: SystemResources["storageHint"] =
    platform === "linux"
      ? ((yield* readRootRotational) ?? "unknown")
      : platform === "darwin"
        ? "ssd"
        : "unknown"
  if (platform === "linux") {
    const memInfo = yield* readMemInfo
    const host = parseMemInfo(memInfo)
    const cgroup = yield* Effect.tryPromise({
      try: readLinuxCgroupLimits,
      catch: () => new Error("Failed to read cgroup limits"),
    }).pipe(Effect.orElseSucceed(() => ({}) as Awaited<ReturnType<typeof readLinuxCgroupLimits>>))
    const memoryLimitMB = cgroup.memoryLimitBytes ? cgroup.memoryLimitBytes / 1024 / 1024 : undefined
    const cgroupAvailableMB =
      cgroup.memoryAvailableBytes === undefined ? undefined : cgroup.memoryAvailableBytes / 1024 / 1024
    const totalMemoryMB = Math.max(1, Math.round(Math.min(host.totalMemoryMB, memoryLimitMB ?? Number.POSITIVE_INFINITY)))
    const availableMemoryMB = Math.max(
      0,
      Math.round(Math.min(host.availableMemoryMB, cgroupAvailableMB ?? Number.POSITIVE_INFINITY)),
    )
    const hostCpuCores = Math.max(1, availableParallelism())
    const cpuCores = Math.max(1, Math.min(hostCpuCores, Math.floor(cgroup.cpuQuotaCores ?? Number.POSITIVE_INFINITY)))
    return { totalMemoryMB, availableMemoryMB, cpuCores, platform, storageHint: storage }
  }
  if (platform === "darwin") {
    const memSizeOutput = yield* readMemSize
    const vmStatOutput = yield* readVmStat
    const totalBytes = parseInt(memSizeOutput.trim(), 10)
    const pageSize = 4096
    const availableBytes =
      (parseVmStatPages(vmStatOutput, "Pages free") + parseVmStatPages(vmStatOutput, "Pages inactive")) * pageSize
    return {
      totalMemoryMB: Math.round(totalBytes / 1024 / 1024),
      availableMemoryMB: Math.round(availableBytes / 1024 / 1024),
      cpuCores: Math.max(1, availableParallelism()),
      platform,
      storageHint: storage,
    }
  }
  return {
    totalMemoryMB: Math.round(totalmem() / 1024 / 1024),
    availableMemoryMB: Math.round(freemem() / 1024 / 1024),
    cpuCores: Math.max(1, availableParallelism()),
    platform,
    storageHint: storage,
  }
})

const fallback = (): SystemResources => ({
  totalMemoryMB: 4096,
  availableMemoryMB: 1024,
  cpuCores: Math.max(1, availableParallelism()),
  platform: mapPlatform(process.platform),
  storageHint: "unknown",
})

export const detectSystemResources: Effect.Effect<SystemResources, never, never> = detectInternal().pipe(
  Effect.catchCause((cause) =>
    Effect.logError("Adaptive detect failed", { cause }).pipe(Effect.as(fallback())),
  ),
)
