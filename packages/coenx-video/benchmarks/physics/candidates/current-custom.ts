import { LivePhysicsWorld } from "../../../src/physics/live"
import type { PhysicsFixture } from "../fixture-types"
import { hashStates } from "./hash"
import type { CandidateAdapter, PhysicsState } from "./types"

export const currentCustom: CandidateAdapter = {
  id: "coenx-live-custom",
  version: "workspace-head",
  capabilities: {
    circles: true,
    boxes: true,
    distanceJoints: false,
    revoluteJoints: false,
    determinism: "same-runtime",
    nativeSnapshotRestore: false,
  },
  async run(fixture: PhysicsFixture) {
    if (fixture.joints.length)
      throw new Error(`Current solver does not implement ${fixture.joints.length} fixture joints`)
    const started = performance.now()
    const geometry = new Map(
      fixture.bodies.map((body) => [
        body.id,
        { x: body.position[0], y: body.position[1], width: body.size[0], height: body.size[1] },
      ]),
    )
    const world = new LivePhysicsWorld(
      {
        gravity: [...fixture.gravity],
        bodies: fixture.bodies.map((body) => ({
          nodeId: body.id,
          position: [...body.position],
          velocity: [...body.velocity],
          size: [...body.size],
          mass: body.mass,
          isStatic: body.isStatic,
          collider: body.shape === "circle" ? "circle" : "aabb",
          restitution: body.restitution,
        })),
      },
      geometry,
    )
    const setupMs = performance.now() - started
    const byStep = new Map<number, PhysicsFixture["inputLog"]>()
    for (const input of fixture.inputLog) byStep.set(input.step, [...(byStep.get(input.step) ?? []), input])
    const stepLatencyMs: number[] = []
    const snapshotBytes: number[] = []
    const snapshotCaptureMs: number[] = []
    const statesAtCheckpoints: Array<{ step: number; hash: string }> = []
    const capture = (step: number) => {
      if (!fixture.snapshots.some((snapshot) => snapshot.completedSteps === step)) return
      const captureStarted = performance.now()
      const states = readStates(world, fixture)
      statesAtCheckpoints.push({ step, hash: hashStates(states) })
      snapshotBytes.push(Buffer.byteLength(JSON.stringify(states)))
      snapshotCaptureMs.push(performance.now() - captureStarted)
    }
    capture(0)
    for (let step = 0; step < fixture.durationSteps; step++) {
      for (const input of byStep.get(step) ?? []) {
        const body = fixture.bodies.find((item) => item.id === input.bodyId)!
        world.applyImpulse(input.bodyId, input.impulse[0] / body.mass, input.impulse[1] / body.mass)
      }
      const before = performance.now()
      world.step(fixture.fixedTimeStepSeconds)
      stepLatencyMs.push(performance.now() - before)
      capture(step + 1)
    }
    const stateHash = hashStates(readStates(world, fixture))
    return {
      setupMs,
      elapsedMs: performance.now() - started,
      stepLatencyMs,
      snapshotBytes,
      snapshotCaptureMs,
      snapshotRestoreMs: [],
      snapshotRestore: { native: false, tested: false, matchesCheckpoint: null, checkpointStep: null },
      stateHash,
      statesAtCheckpoints,
      notes: [
        "Custom TypeScript LivePhysicsWorld, tested only on the same Bun/host runtime; no cross-platform determinism claim.",
        "Collision detection is pairwise O(n^2); no broad-phase acceleration is present in this implementation.",
        "The live solver has no joints or native snapshot/restore; fixture capture is JSON state only.",
      ],
    }
  },
}

function readStates(world: LivePhysicsWorld, fixture: PhysicsFixture): PhysicsState[] {
  const poses = world.poses()
  return fixture.bodies.map((body) => {
    const pose = poses.get(body.id)!
    return {
      id: body.id,
      x: pose.x,
      y: pose.y,
      vx: pose.velocityX,
      vy: pose.velocityY,
    }
  })
}
