import Box2D from "box2d3-wasm-v7/compat"
import type { PhysicsFixture } from "../fixture-types"
import { hashStates } from "./hash"
import type { CandidateAdapter, PhysicsState } from "./types"

const PIXELS_PER_METER = 100
let modulePromise: Promise<any> | undefined

function loadBox2D() {
  modulePromise ??= Box2D()
  return modulePromise
}

export const box2d3: CandidateAdapter = {
  id: "box2d3-wasm-box2d-3.3.0",
  version: "Box2D 3.3.0 (box2d3-wasm wrapper 7.0.1)",
  capabilities: {
    circles: true,
    boxes: true,
    distanceJoints: true,
    revoluteJoints: true,
    determinism: "cross-platform",
    nativeSnapshotRestore: true,
  },
  async initialize() {
    await loadBox2D()
  },
  async run(fixture: PhysicsFixture) {
    const b2 = await loadBox2D()
    const started = performance.now()
    const worldDef = b2.b2DefaultWorldDef()
    worldDef.gravity.Set(fixture.gravity[0] / PIXELS_PER_METER, fixture.gravity[1] / PIXELS_PER_METER)
    worldDef.enableSleep = false
    worldDef.enableContinuous = true
    worldDef.workerCount = 1
    const worldId = b2.b2CreateWorld(worldDef)
    worldDef.delete()
    const bodies = new Map<string, any>()
    for (const spec of fixture.bodies) {
      const bodyDef = b2.b2DefaultBodyDef()
      bodyDef.type = spec.isStatic ? b2.b2BodyType.b2_staticBody : b2.b2BodyType.b2_dynamicBody
      bodyDef.position.Set(spec.position[0] / PIXELS_PER_METER, spec.position[1] / PIXELS_PER_METER)
      bodyDef.linearVelocity.Set(spec.velocity[0] / PIXELS_PER_METER, spec.velocity[1] / PIXELS_PER_METER)
      bodyDef.rotation.SetAngle(spec.angle ?? 0)
      bodyDef.angularVelocity = spec.angularVelocity ?? 0
      bodyDef.enableSleep = false
      const bodyId = b2.b2CreateBody(worldId, bodyDef)
      bodyDef.delete()

      const shapeDef = b2.b2DefaultShapeDef()
      const area =
        spec.shape === "circle"
          ? Math.PI * Math.pow(Math.min(spec.size[0], spec.size[1]) / (2 * PIXELS_PER_METER), 2)
          : (spec.size[0] / PIXELS_PER_METER) * (spec.size[1] / PIXELS_PER_METER)
      shapeDef.density = spec.isStatic ? 0 : spec.mass / Math.max(area, 1e-8)
      shapeDef.material.friction = spec.friction ?? 0.5
      shapeDef.material.restitution = spec.restitution ?? 0
      if (spec.shape === "circle") {
        const circle = new b2.b2Circle()
        circle.center.Set(0, 0)
        circle.radius = Math.min(spec.size[0], spec.size[1]) / (2 * PIXELS_PER_METER)
        b2.b2CreateCircleShape(bodyId, shapeDef, circle)
        circle.delete()
      } else {
        const polygon = b2.b2MakeBox(spec.size[0] / (2 * PIXELS_PER_METER), spec.size[1] / (2 * PIXELS_PER_METER))
        b2.b2CreatePolygonShape(bodyId, shapeDef, polygon)
        polygon.delete()
      }
      shapeDef.delete()
      bodies.set(spec.id, bodyId)
    }

    for (const joint of fixture.joints) {
      const bodyIdA = bodies.get(joint.bodyA)
      const bodyIdB = bodies.get(joint.bodyB)
      if (!bodyIdA || !bodyIdB) throw new Error(`${fixture.id}: missing Box2D joint bodies for ${joint.id}`)
      if (joint.type === "distance") {
        const def = b2.b2DefaultDistanceJointDef()
        def.base.bodyIdA = bodyIdA
        def.base.bodyIdB = bodyIdB
        def.base.localFrameA.p.Set(
          (joint.anchorA?.[0] ?? 0) / PIXELS_PER_METER,
          (joint.anchorA?.[1] ?? 0) / PIXELS_PER_METER,
        )
        def.base.localFrameB.p.Set(
          (joint.anchorB?.[0] ?? 0) / PIXELS_PER_METER,
          (joint.anchorB?.[1] ?? 0) / PIXELS_PER_METER,
        )
        def.base.localFrameA.q.SetAngle(0)
        def.base.localFrameB.q.SetAngle(0)
        def.length = (joint.restLength ?? 1) / PIXELS_PER_METER
        def.enableSpring = true
        def.hertz = joint.frequencyHz ?? 4
        def.dampingRatio = joint.dampingRatio ?? 0.1
        def.enableLimit = joint.minLength !== undefined || joint.maxLength !== undefined
        def.minLength = (joint.minLength ?? joint.restLength ?? 1) / PIXELS_PER_METER
        def.maxLength = (joint.maxLength ?? joint.restLength ?? 1) / PIXELS_PER_METER
        b2.b2CreateDistanceJoint(worldId, def)
        def.delete()
      } else if (joint.type === "revolute") {
        const def = b2.b2DefaultRevoluteJointDef()
        def.base.bodyIdA = bodyIdA
        def.base.bodyIdB = bodyIdB
        def.base.localFrameA.p.Set(
          (joint.anchorA?.[0] ?? 0) / PIXELS_PER_METER,
          (joint.anchorA?.[1] ?? 0) / PIXELS_PER_METER,
        )
        def.base.localFrameB.p.Set(
          (joint.anchorB?.[0] ?? 0) / PIXELS_PER_METER,
          (joint.anchorB?.[1] ?? 0) / PIXELS_PER_METER,
        )
        def.base.localFrameA.q.SetAngle(0)
        def.base.localFrameB.q.SetAngle(0)
        def.enableLimit = joint.lowerLimit !== undefined && joint.upperLimit !== undefined
        def.lowerAngle = joint.lowerLimit ?? 0
        def.upperAngle = joint.upperLimit ?? 0
        def.enableMotor = (joint.maxMotorForce ?? 0) > 0
        def.motorSpeed = joint.motorSpeed ?? 0
        b2.b2CreateRevoluteJoint(worldId, def)
        def.delete()
      } else {
        throw new Error(`${fixture.id}: unsupported Box2D 3.3 joint type ${joint.type}`)
      }
    }

    const setupMs = performance.now() - started
    const stepLatencyMs: number[] = []
    const snapshotBytes: number[] = []
    const snapshotCaptureMs: number[] = []
    const nativeSnapshots = new Map<number, Uint8Array>()
    const checkpointStates: Array<{ step: number; hash: string }> = []
    const inputByStep = new Map<number, PhysicsFixture["inputLog"]>()
    for (const input of fixture.inputLog) inputByStep.set(input.step, [...(inputByStep.get(input.step) ?? []), input])
    const capture = (step: number) => {
      if (!fixture.snapshots.some((snapshot) => snapshot.completedSteps === step)) return
      const captureStarted = performance.now()
      const states = readStates(b2, fixture, bodies)
      checkpointStates.push({ step, hash: hashStates(states) })
      const snapshot = b2.b2World_GetSnapshot(worldId) as Uint8Array
      nativeSnapshots.set(step, snapshot)
      snapshotBytes.push(snapshot.byteLength)
      snapshotCaptureMs.push(performance.now() - captureStarted)
    }
    capture(0)
    for (let step = 0; step < fixture.durationSteps; step++) {
      for (const input of inputByStep.get(step) ?? []) {
        const impulse = new b2.b2Vec2()
        impulse.Set(input.impulse[0] / PIXELS_PER_METER, input.impulse[1] / PIXELS_PER_METER)
        b2.b2Body_ApplyLinearImpulseToCenter(bodies.get(input.bodyId), impulse, true)
        impulse.delete()
      }
      const before = performance.now()
      b2.b2World_Step(worldId, fixture.fixedTimeStepSeconds, 1)
      stepLatencyMs.push(performance.now() - before)
      capture(step + 1)
    }
    const states = readStates(b2, fixture, bodies)
    const stateHash = hashStates(states)
    const firstSnapshot = nativeSnapshots.entries().next().value as [number, Uint8Array] | undefined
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
      const restored = b2.b2World_RestoreFromSnapshot(worldId, snapshot) as boolean
      if (!restored) throw new Error(`${fixture.id}: Box2D 3.3 snapshot restore API returned false`)
      const restoredHash = hashStates(readStates(b2, fixture, bodies))
      const matchesCheckpoint = expected?.hash === restoredHash
      snapshotRestoreMs.push(performance.now() - restoreStarted)
      snapshotRestore = { native: true, tested: true, matchesCheckpoint, checkpointStep }
      if (!matchesCheckpoint)
        throw new Error(`${fixture.id}: Box2D 3.3 snapshot restore hash mismatch at step ${checkpointStep}`)
    }
    const elapsedMs = performance.now() - started
    b2.b2DestroyWorld(worldId)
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
        "Pinned box2d3-wasm wrapper 7.0.1 at wrapper commit 991de24; its Box2D submodule is e79427d, whose CMake project version is 3.3.0.",
        "The compatibility build is used to avoid the threaded WASM loader hanging in Bun; its native Box2D 3.3 snapshot bindings return Uint8Array state images, restored in place and checked by body-state hash.",
        "Body mass is approximated by area-normalized shape density; coordinate scale is 100 px/m.",
        "Box2D 3.3 joint definitions use local frames; distance spring frequency and damping ratio are passed through directly.",
        "The default Box2D 7.0.1 package entry did not complete initialization in Bun within an 18-second smoke-test timeout; the /compat entry initialized and passed the same world/snapshot checks.",
      ],
    }
  },
}

function readStates(b2: any, fixture: PhysicsFixture, bodies: Map<string, any>): PhysicsState[] {
  return fixture.bodies.map((spec) => {
    const bodyId = bodies.get(spec.id)
    const position = b2.b2Body_GetPosition(bodyId)
    const velocity = b2.b2Body_GetLinearVelocity(bodyId)
    const rotation = b2.b2Body_GetRotation(bodyId)
    const state = {
      id: spec.id,
      x: position.x * PIXELS_PER_METER,
      y: position.y * PIXELS_PER_METER,
      vx: velocity.x * PIXELS_PER_METER,
      vy: velocity.y * PIXELS_PER_METER,
      angle: rotation.GetAngle(),
      angularVelocity: b2.b2Body_GetAngularVelocity(bodyId),
    }
    position.delete()
    velocity.delete()
    rotation.delete()
    return state
  })
}
