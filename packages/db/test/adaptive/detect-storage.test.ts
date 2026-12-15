import { describe, expect, test } from "bun:test"
import { resolveBlockDeviceStorageHint, type SysfsStorageReader } from "../../src/adaptive/detect"

function fakeSysfs(
  devices: Record<string, { rotational?: "0" | "1"; slaves?: string[]; realpath?: string }>,
): SysfsStorageReader {
  return {
    realpath: async (file) => {
      const name = file.startsWith("/dev/") ? file.slice("/dev/".length) : file.replace("/sys/class/block/", "")
      const device = devices[name]
      if (!device) throw new Error("not found")
      return device.realpath ?? ("/sys/devices/block/" + name)
    },
    readEntries: async (directory) => {
      const name = directory.split("/").slice(-2, -1)[0]!
      const device = devices[name]
      if (!device?.slaves) throw new Error("no slaves")
      return device.slaves
    },
    readText: async (file) => {
      const parts = file.split("/")
      const queueIndex = parts.indexOf("queue")
      if (queueIndex < 0) throw new Error("no queue")
      const name = parts[queueIndex - 1]!
      const rotational = devices[name]?.rotational
      if (rotational === undefined) throw new Error("no rotational flag")
      return rotational
    },
  }
}

describe("Linux block-device storage resolution", () => {
  test("resolves NVMe partitions through their whole-disk parent", async () => {
    const reader = fakeSysfs({
      nvme0n1p2: { realpath: "/sys/devices/pci/nvme0/nvme0n1/nvme0n1p2" },
      nvme0n1: { rotational: "0", realpath: "/sys/devices/pci/nvme0/nvme0n1" },
    })
    expect(await resolveBlockDeviceStorageHint("/dev/nvme0n1p2", "/sys", reader)).toBe("ssd")
  })

  test("resolves MMC partitions without stripping the wrong suffix", async () => {
    const reader = fakeSysfs({
      mmcblk0p2: { realpath: "/sys/devices/platform/mmcblk0/mmcblk0p2" },
      mmcblk0: { rotational: "0", realpath: "/sys/devices/platform/mmcblk0" },
    })
    expect(await resolveBlockDeviceStorageHint("/dev/mmcblk0p2", "/sys", reader)).toBe("ssd")
  })

  test("resolves spinning SATA partitions", async () => {
    const reader = fakeSysfs({
      sda2: { realpath: "/sys/devices/pci/sda/sda2" },
      sda: { rotational: "1", realpath: "/sys/devices/pci/sda" },
    })
    expect(await resolveBlockDeviceStorageHint("/dev/sda2", "/sys", reader)).toBe("hdd")
  })

  test("aggregates device-mapper slaves conservatively", async () => {
    const reader = fakeSysfs({
      "dm-0": { slaves: ["nvme0n1p2", "sda2"], realpath: "/sys/devices/virtual/block/dm-0" },
      nvme0n1p2: { realpath: "/sys/devices/pci/nvme0/nvme0n1/nvme0n1p2" },
      nvme0n1: { rotational: "0", realpath: "/sys/devices/pci/nvme0/nvme0n1" },
      sda2: { realpath: "/sys/devices/pci/sda/sda2" },
      sda: { rotational: "1", realpath: "/sys/devices/pci/sda" },
    })
    expect(await resolveBlockDeviceStorageHint("/dev/dm-0", "/sys", reader)).toBe("hdd")
  })

  test("returns SSD only when every device-mapper slave is SSD", async () => {
    const reader = fakeSysfs({
      "dm-1": { slaves: ["nvme0n1p2"], realpath: "/sys/devices/virtual/block/dm-1" },
      nvme0n1p2: { realpath: "/sys/devices/pci/nvme0/nvme0n1/nvme0n1p2" },
      nvme0n1: { rotational: "0", realpath: "/sys/devices/pci/nvme0/nvme0n1" },
    })
    expect(await resolveBlockDeviceStorageHint("/dev/dm-1", "/sys", reader)).toBe("ssd")
  })
})
