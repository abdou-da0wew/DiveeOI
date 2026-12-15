import { createHash } from "node:crypto"
import { LivePhysicsWorld } from "../../src/physics/live"
import type { PhysicsFixture } from "./fixture-types"

export interface PhysicsReplayCheckpoint {
  id: string
  completedSteps: number
  sha256: string
}

export interface PhysicsReplayTrace {
  fixtureId: string
  engine: "coenx-live-custom"
  executedSteps: number
  checkpoints: PhysicsReplayCheckpoint[]
}

export function replayWithCurrentLivePhysics(fixture: PhysicsFixture): PhysicsReplayTrace {
  if (fixture.joints.length > 0) {
    throw new Error(`Current live solver does not implement ${fixture.joints.length} fixture joints`)
  }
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
  const inputs = new Map<number, typeof fixture.inputLog>()
  for (const input of fixture.inputLog) inputs.set(input.step, [...(inputs.get(input.step) ?? []), input])
  const checkpoints: PhysicsReplayCheckpoint[] = []
  const capture = (completedSteps: number) => {
    const poses = world.poses()
    const ordered = fixture.bodies.map((body) => {
      const pose = poses.get(body.id)!
      return [body.id, pose.x, pose.y, pose.velocityX, pose.velocityY]
    })
    const sha256 = createHash("sha256").update(JSON.stringify(ordered)).digest("hex")
    const checkpoint = fixture.snapshots.find((item) => item.completedSteps === completedSteps)
    if (checkpoint) checkpoints.push({ id: checkpoint.id, completedSteps, sha256 })
  }

  capture(0)
  for (let step = 0; step < fixture.durationSteps; step++) {
    for (const input of inputs.get(step) ?? []) {
      const body = fixture.bodies.find((item) => item.id === input.bodyId)!
      world.applyImpulse(input.bodyId, input.impulse[0] / body.mass, input.impulse[1] / body.mass)
    }
    world.step(fixture.fixedTimeStepSeconds)
    capture(step + 1)
  }
  return { fixtureId: fixture.id, engine: "coenx-live-custom", executedSteps: fixture.durationSteps, checkpoints }
}
