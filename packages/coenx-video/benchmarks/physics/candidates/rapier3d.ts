import RAPIER from "@dimforge/rapier3d-deterministic-compat"
import type { PhysicsFixture } from "../fixture-types"
import { hashStates } from "./hash"
import type { CandidateAdapter, PhysicsState } from "./types"

const PIXELS_PER_METER = 100
let initialized: Promise<void> | undefined

function init() {
  initialized ??= RAPIER.init()
  return initialized
}

export const rapier3d: CandidateAdapter = {
  id: "rapier3d-deterministic-compat",
  version: "0.21.0",
  capabilities: {
    circles: true,
    boxes: true,
    distanceJoints: true,
    revoluteJoints: true,
    determinism: "cross-platform",
    nativeSnapshotRestore: true,
  },
  async initialize() {
    await init()
  },
  async run(fixture: PhysicsFixture) {
    await init()
    const started = performance.now()
    const world = new RAPIER.World({
      x: fixture.gravity[0] / PIXELS_PER_METER,
      y: fixture.gravity[1] / PIXELS_PER_METER,
      z: 0,
    })
    world.timestep = fixture.fixedTimeStepSeconds
    const bodies = new Map<string, any>()
    for (const spec of fixture.bodies) {
      const angle = spec.angle ?? 0
      const descriptor = (spec.isStatic ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
        .setTranslation(spec.position[0] / PIXELS_PER_METER, spec.position[1] / PIXELS_PER_METER, 0)
        .setLinvel(spec.velocity[0] / PIXELS_PER_METER, spec.velocity[1] / PIXELS_PER_METER, 0)
        .setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) })
        .setAngvel({ x: 0, y: 0, z: spec.angularVelocity ?? 0 })
      if (!spec.isStatic) descriptor.setAdditionalMass(spec.mass)
      const rigidBody = world.createRigidBody(descriptor)
      const halfWidth = spec.size[0] / (2 * PIXELS_PER_METER)
      const halfHeight = spec.size[1] / (2 * PIXELS_PER_METER)
      const collider = (
        spec.shape === "circle"
          ? RAPIER.ColliderDesc.ball(Math.min(halfWidth, halfHeight))
          : RAPIER.ColliderDesc.cuboid(halfWidth, halfHeight, 0.025)
      )
        .setDensity(0)
        .setRestitution(spec.restitution ?? 0)
        .setFriction(spec.friction ?? 0.5)
      world.createCollider(collider, rigidBody)
      bodies.set(spec.id, rigidBody)
    }

    for (const joint of fixture.joints) {
      const bodyA = bodies.get(joint.bodyA)
      const bodyB = bodies.get(joint.bodyB)
      if (!bodyA || !bodyB) throw new Error(`${fixture.id}: missing joint bodies for ${joint.id}`)
      const anchorA = joint.anchorA
        ? { x: joint.anchorA[0] / PIXELS_PER_METER, y: joint.anchorA[1] / PIXELS_PER_METER, z: 0 }
        : { x: 0, y: 0, z: 0 }
      const anchorB = joint.anchorB
        ? { x: joint.anchorB[0] / PIXELS_PER_METER, y: joint.anchorB[1] / PIXELS_PER_METER, z: 0 }
        : { x: 0, y: 0, z: 0 }
      let data: any
      if (joint.type === "distance") {
        const specA = fixture.bodies.find((body) => body.id === joint.bodyA)!
        const specB = fixture.bodies.find((body) => body.id === joint.bodyB)!
        const massA = specA.isStatic ? 0 : specA.mass
        const massB = specB.isStatic ? 0 : specB.mass
        const reducedMass = massA === 0 ? massB : massB === 0 ? massA : (massA * massB) / (massA + massB)
        const angularFrequency = 2 * Math.PI * (joint.frequencyHz ?? 4)
        const stiffness = reducedMass * angularFrequency * angularFrequency
        const damping = 2 * (joint.dampingRatio ?? 0.1) * Math.sqrt(stiffness * reducedMass)
        data = RAPIER.JointData.spring((joint.restLength ?? 1) / PIXELS_PER_METER, stiffness, damping, anchorA, anchorB)
      } else if (joint.type === "revolute") {
        data = RAPIER.JointData.revolute(anchorA, anchorB, { x: 0, y: 0, z: 1 })
        if (joint.lowerLimit !== undefined && joint.upperLimit !== undefined) {
          data.limitsEnabled = true
          data.limits = [joint.lowerLimit, joint.upperLimit]
        }
      } else {
        throw new Error(`${fixture.id}: unsupported Rapier 3D joint type ${joint.type}`)
      }
      world.createImpulseJoint(data, bodyA, bodyB, true)
    }

    const setupMs = performance.now() - started
    const snapshots = new Map<number, Uint8Array>()
    const checkpointStates: Array<{ step: number; hash: string }> = []
    const snapshotBytes: number[] = []
    const snapshotCaptureMs: number[] = []
    const inputByStep = new Map<number, PhysicsFixture["inputLog"]>()
    for (const input of fixture.inputLog) inputByStep.set(input.step, [...(inputByStep.get(input.step) ?? []), input])
    const capture = (step: number) => {
      if (!fixture.snapshots.some((item) => item.completedSteps === step)) return
      const captureStarted = performance.now()
      const states = readStates(fixture, bodies)
      checkpointStates.push({ step, hash: hashStates(states) })
      const snapshot = world.takeSnapshot()
      snapshots.set(step, snapshot)
      snapshotBytes.push(snapshot.byteLength)
      snapshotCaptureMs.push(performance.now() - captureStarted)
    }
    capture(0)
    const stepLatencyMs: number[] = []
    for (let step = 0; step < fixture.durationSteps; step++) {
      for (const input of inputByStep.get(step) ?? []) {
        const spec = fixture.bodies.find((item) => item.id === input.bodyId)!
        bodies
          .get(input.bodyId)
          ?.applyImpulse({ x: input.impulse[0] / PIXELS_PER_METER, y: input.impulse[1] / PIXELS_PER_METER, z: 0 }, true)
        if (!spec) throw new Error(`${fixture.id}: unknown input body ${input.bodyId}`)
      }
      const before = performance.now()
      world.step()
      stepLatencyMs.push(performance.now() - before)
      capture(step + 1)
    }
    const stateHash = hashStates(readStates(fixture, bodies))
    const firstSnapshot = snapshots.entries().next().value as [number, Uint8Array] | undefined
    const snapshotRestoreMs: number[] = []
    let snapshotRestore = {
      native: true,
      tested: false,
      matchesCheckpoint: null as boolean | null,
      checkpointStep: null as number | null,
    }
    if (firstSnapshot) {
      const [checkpointStep, snapshot] = firstSnapshot
      const expected = checkpointStates.find((checkpoint) => checkpoint.step === checkpointStep)
      const restoreStarted = performance.now()
      const restored = RAPIER.World.restoreSnapshot(snapshot)
      const restoredBodies = new Map(
        fixture.bodies.map((spec) => [spec.id, restored.getRigidBody(bodies.get(spec.id).handle)]),
      )
      const restoredHash = hashStates(readStates(fixture, restoredBodies))
      const matchesCheckpoint = expected?.hash === restoredHash
      snapshotRestoreMs.push(performance.now() - restoreStarted)
      snapshotRestore = { native: true, tested: true, matchesCheckpoint, checkpointStep }
      restored.free()
      if (!matchesCheckpoint)
        throw new Error(`${fixture.id}: Rapier 3D snapshot restore hash mismatch at step ${checkpointStep}`)
    }
    const elapsedMs = performance.now() - started
    world.free()
    return {
      setupMs,
      elapsedMs,
      stepLatencyMs,
      snapshotBytes,
      snapshotCaptureMs,
      snapshotRestoreMs,
      snapshotRestore,
      stateHash,
      statesAtCheckpoints: checkpointStates,
      notes: [
        "2D fixture is embedded in the XY plane of a 3D world with 0.05 m box depth and zero z gravity/velocity.",
        "Distance joints are spring approximations; compare their stability separately from Box2D's fixed-length distance joint.",
        "Snapshot capture and restoration use native Rapier world snapshots.",
      ],
    }
  },
}

function readStates(fixture: PhysicsFixture, bodies: Map<string, any>): PhysicsState[] {
  return fixture.bodies.map((spec) => {
    const body = bodies.get(spec.id)
    const position = body.translation()
    const velocity = body.linvel()
    const rotation = body.rotation()
    const angular = body.angvel()
    return {
      id: spec.id,
      x: position.x * PIXELS_PER_METER,
      y: position.y * PIXELS_PER_METER,
      vx: velocity.x * PIXELS_PER_METER,
      vy: velocity.y * PIXELS_PER_METER,
      angle: 2 * Math.atan2(rotation.z, rotation.w),
      angularVelocity: angular.z,
    }
  })
}
