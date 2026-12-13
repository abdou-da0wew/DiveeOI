import { describe, expect, it } from "bun:test"
import { createPhysicsFixtures } from "../../benchmarks/physics/fixtures"
import { replayWithCurrentLivePhysics } from "../../benchmarks/physics/replay"

describe("physics fixture replay harness", () => {
  it("replays the seeded input log to identical checkpoint hashes", () => {
    const fixture = createPhysicsFixtures().find((item) => item.category === "snapshot-replay")!
    const first = replayWithCurrentLivePhysics(fixture)
    const second = replayWithCurrentLivePhysics(fixture)
    expect(first.engine).toBe("coenx-live-custom")
    expect(first.executedSteps).toBe(240)
    expect(first.checkpoints).toHaveLength(5)
    expect(first.checkpoints).toEqual(second.checkpoints)
    expect(new Set(first.checkpoints.map((checkpoint) => checkpoint.sha256)).size).toBe(5)
  })

  it("refuses to benchmark joint fixtures on a solver that cannot enforce joints", () => {
    const fixture = createPhysicsFixtures().find((item) => item.id === "joints-distance-chain-16")!
    expect(() => replayWithCurrentLivePhysics(fixture)).toThrow("does not implement 16 fixture joints")
  })
})
