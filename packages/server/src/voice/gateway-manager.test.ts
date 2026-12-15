import { describe, expect, test } from "bun:test"
import { createVoiceGatewayManager, type ManagedVoiceChild } from "./gateway-manager"

class FakeChild implements ManagedVoiceChild {
  private finish!: (code: number) => void
  readonly exited = new Promise<number>((resolve) => {
    this.finish = resolve
  })
  readonly signals: NodeJS.Signals[] = []

  constructor(readonly pid: number) {}

  kill(signal: NodeJS.Signals = "SIGTERM") {
    this.signals.push(signal)
    if (signal === "SIGTERM" || signal === "SIGKILL") this.finish(0)
  }

  exit(code = 1) {
    this.finish(code)
  }
}

async function waitFor(predicate: () => boolean, timeoutMs = 500) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
  throw new Error("condition was not met before the test deadline")
}

describe("voice gateway process manager", () => {
  test("uses a healthy external gateway without spawning or owning it", async () => {
    let spawns = 0
    const manager = createVoiceGatewayManager({
      external: true,
      healthy: async () => true,
      spawn: () => {
        spawns++
        return new FakeChild(1)
      },
      log() {},
    })

    expect(await manager.ensure()).toBe(true)
    expect(spawns).toBe(0)
    expect(manager.status()).toEqual({ state: "external", pid: undefined, external: true })

    await manager.shutdown()
    expect(manager.status().state).toBe("external")
    expect(await manager.ensure()).toBe(false)
  })

  test("serializes concurrent startup requests into one supervised child", async () => {
    let healthy = false
    let spawns = 0
    let child: FakeChild | undefined
    const manager = createVoiceGatewayManager({
      external: false,
      healthy: async () => healthy,
      spawn: () => {
        spawns++
        child = new FakeChild(42)
        setTimeout(() => {
          healthy = true
        }, 8)
        return child
      },
      log() {},
      startupTimeoutMs: 150,
      pollIntervalMs: 2,
    })

    const results = await Promise.all([manager.ensure(), manager.ensure(), manager.ensure()])
    expect(results).toEqual([true, true, true])
    expect(spawns).toBe(1)
    expect(manager.status()).toEqual({ state: "running", pid: 42, external: false })

    await manager.shutdown()
    expect(child?.signals).toContain("SIGTERM")
    expect(manager.status().state).toBe("stopped")
  })

  test("does not adopt an unmanaged service on the configured loopback port", async () => {
    let spawns = 0
    const child = new FakeChild(73)
    const manager = createVoiceGatewayManager({
      external: false,
      healthy: async () => true,
      spawn: () => {
        spawns++
        return child
      },
      log() {},
    })

    expect(await manager.ensure()).toBe(true)
    expect(spawns).toBe(1)
    expect(manager.status().pid).toBe(73)
    await manager.shutdown()
  })

  test("kills a child that never becomes healthy and allows an explicit retry", async () => {
    let healthy = false
    let spawns = 0
    const children: FakeChild[] = []
    const manager = createVoiceGatewayManager({
      external: false,
      healthy: async () => healthy,
      spawn: () => {
        const child = new FakeChild(++spawns)
        children.push(child)
        if (spawns === 2)
          setTimeout(() => {
            healthy = true
          }, 4)
        return child
      },
      log() {},
      startupTimeoutMs: 20,
      stopTimeoutMs: 5,
      pollIntervalMs: 2,
    })

    expect(await manager.ensure()).toBe(false)
    expect(children[0]?.signals).toContain("SIGTERM")
    expect(manager.status().state).toBe("failed")
    expect(await manager.ensure()).toBe(true)
    expect(spawns).toBe(2)
    await manager.shutdown()
  })

  test("automatically restarts an unexpectedly exited child with backoff", async () => {
    let healthy = false
    const children: FakeChild[] = []
    const manager = createVoiceGatewayManager({
      external: false,
      healthy: async () => healthy,
      spawn: () => {
        const child = new FakeChild(children.length + 10)
        children.push(child)
        setTimeout(() => {
          healthy = true
        }, 4)
        return child
      },
      log() {},
      startupTimeoutMs: 100,
      pollIntervalMs: 1,
      restartMinDelayMs: 2,
      restartMaxDelayMs: 8,
    })

    expect(await manager.ensure()).toBe(true)
    expect(children).toHaveLength(1)

    healthy = false
    children[0]!.exit(9)

    await waitFor(() => children.length === 2 && manager.status().state === "running")
    expect(children).toHaveLength(2)
    expect(manager.status().pid).toBe(11)

    await manager.shutdown()
    expect(children[1]?.signals).toContain("SIGTERM")
  })

  test("health watchdog restarts a child that remains alive but stops responding", async () => {
    let healthy = true
    const children: FakeChild[] = []
    const manager = createVoiceGatewayManager({
      external: false,
      healthy: async () => healthy,
      spawn: () => {
        const child = new FakeChild(children.length + 100)
        children.push(child)
        if (children.length > 1) {
          setTimeout(() => {
            healthy = true
          }, 3)
        }
        return child
      },
      log() {},
      startupTimeoutMs: 100,
      pollIntervalMs: 1,
      monitorIntervalMs: 3,
      healthFailureThreshold: 2,
      restartMinDelayMs: 2,
      restartMaxDelayMs: 8,
    })

    expect(await manager.ensure()).toBe(true)
    healthy = false

    await waitFor(() => children.length === 2 && manager.status().state === "running")
    expect(children).toHaveLength(2)
    expect(children[0]?.signals).toContain("SIGTERM")
    expect(manager.status().pid).toBe(101)

    await manager.shutdown()
  })

  test("shutdown cancels in-flight startup and permanently prevents later spawn", async () => {
    let resolveHealth!: (value: boolean) => void
    let spawns = 0
    const child = new FakeChild(88)
    const manager = createVoiceGatewayManager({
      external: false,
      healthy: () =>
        new Promise((resolve) => {
          resolveHealth = resolve
        }),
      spawn: () => {
        spawns++
        return child
      },
      log() {},
      startupTimeoutMs: 500,
      pollIntervalMs: 2,
    })

    const starting = manager.ensure()
    await waitFor(() => spawns === 1)
    const stopping = manager.shutdown()
    resolveHealth(false)

    expect(await starting).toBe(false)
    await stopping
    expect(child.signals).toContain("SIGTERM")
    expect(await manager.ensure()).toBe(false)
    expect(spawns).toBe(1)
    expect(manager.status().state).toBe("stopped")
  })
})
