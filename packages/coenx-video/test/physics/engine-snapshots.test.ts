import { describe, expect, it } from "bun:test"
import { createPhysicsFixtures } from "../../benchmarks/physics/fixtures"
import { box2d3 } from "../../benchmarks/physics/candidates/box2d3"
import { box2d3 as box2d32 } from "../../benchmarks/physics/candidates/box2d3-v7"
import { rapier2d } from "../../benchmarks/physics/candidates/rapier2d"
import { rapier3d } from "../../benchmarks/physics/candidates/rapier3d"

describe("physics candidate snapshot and joint adapters", () => {
  it("restores Rapier 2D native world snapshots to the exact checkpoint", async () => {
    const fixture = createPhysicsFixtures().find((item) => item.category === "snapshot-replay")!
    const result = await rapier2d.run(fixture)
    expect(result.snapshotRestore).toEqual({
      native: true,
      tested: true,
      matchesCheckpoint: true,
      checkpointStep: 0,
    })
    expect(result.snapshotCaptureMs).toHaveLength(fixture.snapshots.length)
    expect(result.snapshotRestoreMs).toHaveLength(1)
  })

  it("restores Rapier 3D native world snapshots to the exact checkpoint", async () => {
    const fixture = createPhysicsFixtures().find((item) => item.category === "snapshot-replay")!
    const result = await rapier3d.run(fixture)
    expect(result.snapshotRestore).toEqual({
      native: true,
      tested: true,
      matchesCheckpoint: true,
      checkpointStep: 0,
    })
    expect(result.snapshotCaptureMs).toHaveLength(fixture.snapshots.length)
    expect(result.snapshotRestoreMs).toHaveLength(1)
  })

  it("runs Box2D 3.1 distance and revolute joints without pretending JSON checkpoints are native snapshots", async () => {
    const fixtures = createPhysicsFixtures().filter((item) => item.category === "joints")
    for (const fixture of fixtures) {
      const result = await box2d3.run(fixture)
      expect(result.snapshotRestore).toEqual({
        native: false,
        tested: false,
        matchesCheckpoint: null,
        checkpointStep: null,
      })
      expect(result.snapshotBytes).toHaveLength(fixture.snapshots.length)
      expect(result.snapshotCaptureMs).toHaveLength(fixture.snapshots.length)
    }
  })

  it("restores Box2D 3.3 native snapshots and runs both joint fixtures", async () => {
    const fixtures = createPhysicsFixtures().filter(
      (item) => item.category === "joints" || item.category === "snapshot-replay",
    )
    for (const fixture of fixtures) {
      const result = await box2d32.run(fixture)
      expect(result.snapshotRestore).toEqual({
        native: true,
        tested: true,
        matchesCheckpoint: true,
        checkpointStep: 0,
      })
      expect(result.snapshotBytes).toHaveLength(fixture.snapshots.length)
      expect(result.snapshotRestoreMs).toHaveLength(1)
    }
  })
})
