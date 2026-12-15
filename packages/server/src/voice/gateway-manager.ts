export type VoiceGatewayState = "stopped" | "starting" | "running" | "external" | "stopping" | "failed"

export interface ManagedVoiceChild {
  readonly exited: Promise<number>
  kill(signal?: NodeJS.Signals): void
}

export interface VoiceGatewayManagerOptions {
  external: boolean | (() => boolean)
  healthy: (timeoutMs: number) => Promise<boolean>
  spawn: () => ManagedVoiceChild
  log: (...parts: unknown[]) => void
  startupTimeoutMs?: number
  stopTimeoutMs?: number
  pollIntervalMs?: number
  restartMinDelayMs?: number
  restartMaxDelayMs?: number
  monitorIntervalMs?: number
  healthFailureThreshold?: number
}

export interface VoiceGatewayManager {
  ensure(): Promise<boolean>
  shutdown(): Promise<void>
  status(): { state: VoiceGatewayState; pid?: number; external: boolean }
}

export function createVoiceGatewayManager(options: VoiceGatewayManagerOptions): VoiceGatewayManager {
  const startupTimeoutMs = options.startupTimeoutMs ?? 10_000
  const stopTimeoutMs = options.stopTimeoutMs ?? 2_000
  const pollIntervalMs = options.pollIntervalMs ?? 200
  const restartMinDelayMs = options.restartMinDelayMs ?? 300
  const restartMaxDelayMs = options.restartMaxDelayMs ?? 10_000
  const monitorIntervalMs = options.monitorIntervalMs ?? 15_000
  const healthFailureThreshold = Math.max(1, options.healthFailureThreshold ?? 2)

  const isExternal = (): boolean => (typeof options.external === "function" ? options.external() : options.external)

  let state: VoiceGatewayState = isExternal() ? "external" : "stopped"
  let child: ManagedVoiceChild | null = null
  let childExited = false
  let ensurePromise: Promise<boolean> | null = null
  let shutdownPromise: Promise<void> | null = null
  let recoveryPromise: Promise<void> | null = null
  let monitorPromise: Promise<void> | null = null
  let desired = false
  let disposed = false
  let everHealthy = false
  let restartAttempt = 0
  const intentionallyStopping = new WeakSet<object>()

  const disposalWaiters = new Set<() => void>()

  function waitOrDisposed(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false
      const onDisposed = () => finish(false)
      const timer = setTimeout(() => finish(true), ms)

      function finish(value: boolean) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        disposalWaiters.delete(onDisposed)
        resolve(value)
      }

      disposalWaiters.add(onDisposed)
    })
  }

  function waitForExit(target: ManagedVoiceChild, timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false
      const timer = setTimeout(() => finish(false), timeoutMs)

      function finish(exited: boolean) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(exited)
      }

      void target.exited.then(
        () => finish(true),
        () => finish(true),
      )
    })
  }

  async function stopChild(target: ManagedVoiceChild): Promise<boolean> {
    intentionallyStopping.add(target)
    if (target === child) state = "stopping"

    try {
      target.kill("SIGTERM")
    } catch {
      // The child may have exited between the state check and kill.
    }

    let exited = await waitForExit(target, stopTimeoutMs)

    if (!exited) {
      options.log("voice gateway did not stop after SIGTERM; sending SIGKILL")
      try {
        target.kill("SIGKILL")
      } catch {
        // The child may have exited between the timeout and kill.
      }
      exited = await waitForExit(target, stopTimeoutMs)
    }

    if (target === child) {
      if (exited) {
        child = null
        childExited = true
        state = disposed ? "stopped" : "failed"
      } else {
        // Keep the handle so a later ensure/shutdown can retry termination.
        state = "failed"
        options.log("voice gateway child did not exit after SIGKILL")
      }
    }

    return exited
  }

  function attach(target: ManagedVoiceChild) {
    child = target
    childExited = false
    state = "starting"

    void target.exited
      .then((code) => {
        if (child !== target) return

        child = null
        childExited = true

        if (disposed || intentionallyStopping.has(target)) {
          state = "stopped"
          return
        }

        state = "failed"
        options.log(`voice gateway process exited unexpectedly (code=${code})`)
        if (everHealthy && desired) scheduleRecovery()
      })
      .catch((error: unknown) => {
        if (child !== target) return

        child = null
        childExited = true

        if (disposed || intentionallyStopping.has(target)) {
          state = "stopped"
          return
        }

        state = "failed"
        options.log("voice gateway exit monitor failed:", String(error))
        if (everHealthy && desired) scheduleRecovery()
      })
  }

  async function waitUntilHealthy(target?: ManagedVoiceChild): Promise<boolean> {
    const deadline = Date.now() + startupTimeoutMs

    while (!disposed && Date.now() < deadline) {
      if (target && (target !== child || childExited)) return false
      const healthy = await options.healthy(Math.min(800, pollIntervalMs * 4))
      if (disposed || (target && (target !== child || childExited))) return false
      if (healthy) return true
      if (!(await waitOrDisposed(pollIntervalMs))) return false
    }

    return false
  }

  function startHealthMonitor() {
    if (isExternal() || disposed || monitorPromise) return

    monitorPromise = (async () => {
      let failures = 0

      while (!disposed) {
        if (!(await waitOrDisposed(monitorIntervalMs))) break

        const target = child
        if (!target || childExited || state !== "running") {
          failures = 0
          continue
        }

        let healthy = false
        try {
          healthy = await options.healthy(Math.min(1_500, monitorIntervalMs))
        } catch {
          healthy = false
        }

        if (disposed || target !== child || childExited) continue
        if (healthy) {
          failures = 0
          continue
        }

        failures += 1
        options.log(`voice gateway health check failed (${failures}/${healthFailureThreshold})`)

        if (failures < healthFailureThreshold) continue

        options.log("voice gateway is unhealthy; restarting the supervised child")
        const stopped = await stopChild(target)
        failures = 0
        if (stopped && !disposed && everHealthy && desired) {
          scheduleRecovery()
          return
        }
      }
    })()
      .catch((error: unknown) => {
        options.log("voice gateway health monitor failed:", String(error))
      })
      .finally(() => {
        monitorPromise = null
        if (!disposed && child && state === "running") startHealthMonitor()
      })
  }

  async function ensureInternal(): Promise<boolean> {
    if (disposed) return false

    if (isExternal()) {
      const healthy = await options.healthy(1_000)
      if (disposed) return false
      state = healthy ? "external" : "failed"
      return healthy
    }

    // In local mode only our own process handle establishes ownership. A
    // random service on the configured loopback port is never adopted.
    if (child && !childExited) {
      const existing = child
      if (await waitUntilHealthy(existing)) {
        state = "running"
        everHealthy = true
        restartAttempt = 0
        startHealthMonitor()
        return true
      }

      if (existing === child && !childExited) {
        const stopped = await stopChild(existing)
        if (!stopped) return false
      }
    }

    if (disposed) return false

    let spawned: ManagedVoiceChild
    try {
      spawned = options.spawn()
    } catch (error) {
      state = "failed"
      options.log("voice gateway spawn failed:", String(error))
      return false
    }

    attach(spawned)
    options.log("voice gateway child started")

    if (await waitUntilHealthy(spawned)) {
      state = "running"
      everHealthy = true
      restartAttempt = 0
      options.log("voice gateway is healthy")
      startHealthMonitor()
      return true
    }

    if (spawned === child && !childExited) {
      await stopChild(spawned)
    }

    if (!disposed) state = "failed"
    options.log("voice gateway did not become healthy before the startup deadline")
    return false
  }

  function ensure(): Promise<boolean> {
    if (disposed) return Promise.resolve(false)
    desired = true
    if (ensurePromise) return ensurePromise

    ensurePromise = ensureInternal().finally(() => {
      ensurePromise = null
    })
    return ensurePromise
  }

  function scheduleRecovery() {
    if (isExternal() || disposed || !desired || !everHealthy || recoveryPromise) return

    recoveryPromise = (async () => {
      while (!disposed && desired) {
        const backoff = Math.min(restartMaxDelayMs, restartMinDelayMs * 2 ** Math.min(restartAttempt, 8))
        restartAttempt += 1

        options.log(`voice gateway recovery scheduled in ${backoff}ms`)
        if (!(await waitOrDisposed(backoff))) return

        if (await ensure()) {
          restartAttempt = 0
          options.log("voice gateway recovered")
          return
        }
      }
    })().finally(() => {
      recoveryPromise = null
      // Cover the narrow race where a replacement exits just as the recovery
      // loop is completing and its exit notification sees the old loop active.
      if (!disposed && desired && everHealthy && !child) scheduleRecovery()
    })
  }

  function shutdown(): Promise<void> {
    if (shutdownPromise) return shutdownPromise

    disposed = true
    desired = false
    for (const wake of [...disposalWaiters]) wake()

    shutdownPromise = (async () => {
      // A startup already in flight may have spawned a process. Let it observe
      // disposal and settle before taking the final child snapshot.
      if (ensurePromise) await ensurePromise.catch(() => false)

      const target = child
      if (target && !childExited) await stopChild(target)

      if (recoveryPromise) await recoveryPromise.catch(() => {})
      if (monitorPromise) await monitorPromise.catch(() => {})
      if (!isExternal()) state = "stopped"
    })()

    return shutdownPromise
  }

  return {
    ensure,
    shutdown,
    status: () => ({
      state,
      pid: child && "pid" in child ? (child as ManagedVoiceChild & { pid?: number }).pid : undefined,
      external: isExternal(),
    }),
  }
}
