export interface VoiceTurnJob {
  sessionID?: string
  turnID?: string
  channelID: string | null
}

export interface CancelledTurnRegistry {
  cancel(sessionID: string, turnID: string): void
  isCancelled(sessionID: string, turnID: string): boolean
  clear(): void
  size(): number
}

export function createCancelledTurnRegistry(options: {
  ttlMs?: number
  maxEntries?: number
  now?: () => number
} = {}): CancelledTurnRegistry {
  const ttlMs = options.ttlMs ?? 120_000
  const maxEntries = options.maxEntries ?? 1024
  const now = options.now ?? Date.now
  const cancelled = new Map<string, number>()

  const key = (sessionID: string, turnID: string) => JSON.stringify([sessionID, turnID])

  function prune(currentTime: number) {
    for (const [entry, expiresAt] of cancelled) {
      if (expiresAt <= currentTime) cancelled.delete(entry)
    }
  }

  return {
    cancel(sessionID, turnID) {
      const currentTime = now()
      prune(currentTime)
      cancelled.set(key(sessionID, turnID), currentTime + ttlMs)
      while (cancelled.size > maxEntries) {
        const oldest = cancelled.keys().next().value
        if (oldest === undefined) break
        cancelled.delete(oldest)
      }
    },
    isCancelled(sessionID, turnID) {
      const currentTime = now()
      prune(currentTime)
      return (cancelled.get(key(sessionID, turnID)) ?? 0) > currentTime
    },
    clear() {
      cancelled.clear()
    },
    size() {
      prune(now())
      return cancelled.size
    },
  }
}

/** Remove only native jobs owned by the exact session + turn pair. */
export function removeVoiceTurnJobs<T extends VoiceTurnJob>(
  jobs: Map<number, T>,
  sessionID: string,
  turnID: string,
): number[] {
  const cancelled: number[] = []
  for (const [id, job] of jobs) {
    if (job.sessionID !== sessionID || job.turnID !== turnID || job.channelID === null) continue
    jobs.delete(id)
    cancelled.push(id)
  }
  return cancelled
}

export interface VoiceTurnCompletionTracker {
  /** Returns true when the browser may be told that this turn is complete now. */
  request(sessionID: string, turnID: string, hasActiveJobs: boolean): boolean
  /** Called after a native TTS job ends; returns true once the requested turn drains. */
  jobsDrained(sessionID: string, turnID: string, hasActiveJobs: boolean): boolean
  cancel(sessionID: string, turnID: string): void
  clear(): void
}

export function createVoiceTurnCompletionTracker(maxEntries = 1024): VoiceTurnCompletionTracker {
  const pending = new Set<string>()
  const completed = new Set<string>()
  const cancelled = new Set<string>()
  const key = (sessionID: string, turnID: string) => JSON.stringify([sessionID, turnID])

  function remember(set: Set<string>, value: string) {
    set.delete(value)
    set.add(value)
    while (set.size > maxEntries) {
      const oldest = set.values().next().value
      if (oldest === undefined) break
      set.delete(oldest)
    }
  }

  return {
    request(sessionID, turnID, hasActiveJobs) {
      const id = key(sessionID, turnID)
      if (cancelled.has(id) || completed.has(id)) return false
      if (hasActiveJobs) {
        remember(pending, id)
        return false
      }
      remember(completed, id)
      pending.delete(id)
      return true
    },
    jobsDrained(sessionID, turnID, hasActiveJobs) {
      const id = key(sessionID, turnID)
      if (hasActiveJobs || cancelled.has(id) || completed.has(id) || !pending.delete(id)) return false
      remember(completed, id)
      return true
    },
    cancel(sessionID, turnID) {
      const id = key(sessionID, turnID)
      pending.delete(id)
      remember(cancelled, id)
    },
    clear() {
      pending.clear()
      completed.clear()
      cancelled.clear()
    },
  }
}
