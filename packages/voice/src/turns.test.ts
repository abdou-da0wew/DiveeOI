import { describe, expect, test } from "bun:test"
import {
  createCancelledTurnRegistry,
  createVoiceTurnCompletionTracker,
  removeVoiceTurnJobs,
  type VoiceTurnJob,
} from "./turns"

describe("voice turn cancellation", () => {
  test("cancellation is scoped to the session and turn pair", () => {
    const registry = createCancelledTurnRegistry()

    registry.cancel("session-a", "turn-1")

    expect(registry.isCancelled("session-a", "turn-1")).toBe(true)
    expect(registry.isCancelled("session-b", "turn-1")).toBe(false)
    expect(registry.isCancelled("session-a", "turn-2")).toBe(false)
  })

  test("cancellation tombstones expire", () => {
    let currentTime = 100
    const registry = createCancelledTurnRegistry({
      ttlMs: 50,
      now: () => currentTime,
    })

    registry.cancel("session-a", "turn-1")
    expect(registry.isCancelled("session-a", "turn-1")).toBe(true)

    currentTime = 150
    expect(registry.isCancelled("session-a", "turn-1")).toBe(false)
    expect(registry.size()).toBe(0)
  })

  test("registry prunes oldest entries when its bound is exceeded", () => {
    let currentTime = 1
    const registry = createCancelledTurnRegistry({
      ttlMs: 1000,
      maxEntries: 2,
      now: () => currentTime,
    })

    registry.cancel("session-a", "turn-1")
    currentTime++
    registry.cancel("session-a", "turn-2")
    currentTime++
    registry.cancel("session-a", "turn-3")

    expect(registry.size()).toBe(2)
    expect(registry.isCancelled("session-a", "turn-1")).toBe(false)
    expect(registry.isCancelled("session-a", "turn-2")).toBe(true)
    expect(registry.isCancelled("session-a", "turn-3")).toBe(true)
  })

  test("removes only native jobs for the matching session and turn", () => {
    const jobs = new Map<number, VoiceTurnJob>([
      [1, { sessionID: "session-a", turnID: "turn-1", channelID: "channel-a" }],
      [2, { sessionID: "session-b", turnID: "turn-1", channelID: "channel-b" }],
      [3, { sessionID: "session-a", turnID: "turn-2", channelID: "channel-a" }],
      [4, { sessionID: "session-a", turnID: "turn-1", channelID: null }],
    ])

    expect(removeVoiceTurnJobs(jobs, "session-a", "turn-1")).toEqual([1])
    expect([...jobs.keys()]).toEqual([2, 3, 4])
  })
})

describe("voice turn completion handshake", () => {
  test("waits for every queued synthesis job before completing a normal turn", () => {
    const tracker = createVoiceTurnCompletionTracker()

    expect(tracker.request("session-a", "turn-1", true)).toBe(false)
    expect(tracker.jobsDrained("session-a", "turn-1", true)).toBe(false)
    expect(tracker.jobsDrained("session-a", "turn-1", false)).toBe(true)
    expect(tracker.jobsDrained("session-a", "turn-1", false)).toBe(false)
    expect(tracker.request("session-a", "turn-1", false)).toBe(false)
  })

  test("completes immediately when a response has no speakable text", () => {
    const tracker = createVoiceTurnCompletionTracker()

    expect(tracker.request("session-a", "code-only-turn", false)).toBe(true)
    expect(tracker.request("session-a", "code-only-turn", false)).toBe(false)
  })

  test("cancellation removes pending completion and late job-drained events stay silent", () => {
    const tracker = createVoiceTurnCompletionTracker()

    expect(tracker.request("session-a", "turn-1", true)).toBe(false)
    tracker.cancel("session-a", "turn-1")
    expect(tracker.jobsDrained("session-a", "turn-1", false)).toBe(false)
    expect(tracker.request("session-a", "turn-1", false)).toBe(false)
  })

  test("completion markers are isolated by session and turn", () => {
    const tracker = createVoiceTurnCompletionTracker()

    expect(tracker.request("session-a", "turn-1", true)).toBe(false)
    expect(tracker.request("session-b", "turn-1", false)).toBe(true)
    expect(tracker.jobsDrained("session-a", "turn-1", false)).toBe(true)
  })
})
