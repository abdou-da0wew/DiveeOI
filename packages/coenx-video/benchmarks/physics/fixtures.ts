import type { PhysicsFixture, PhysicsFixtureBody, PhysicsFixtureJoint, Vec2 } from "./fixture-types"

function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function body(
  id: string,
  position: Vec2,
  options: Partial<Omit<PhysicsFixtureBody, "id" | "position">> = {},
): PhysicsFixtureBody {
  return {
    id,
    shape: options.shape ?? "box",
    position,
    velocity: options.velocity ?? [0, 0],
    size: options.size ?? [20, 20],
    mass: options.mass ?? 1,
    ...(options.isStatic ? { isStatic: true } : {}),
    restitution: options.restitution ?? 0.05,
    friction: options.friction ?? 0.5,
    ...(options.angle === undefined ? {} : { angle: options.angle }),
    ...(options.angularVelocity === undefined ? {} : { angularVelocity: options.angularVelocity }),
  }
}

function bodyCountFixture(count: number): PhysicsFixture {
  const columns = Math.ceil(Math.sqrt(count))
  const bodies = Array.from({ length: count }, (_, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    return body(`body-${String(index).padStart(4, "0")}`, [column * 36 + 18, row * 36 + 18], {
      shape: index % 3 === 0 ? "circle" : "box",
      size: index % 3 === 0 ? [16, 16] : [18, 18],
      mass: 0.75 + (index % 5) * 0.25,
    })
  })
  return fixture(
    `body-count-${String(count).padStart(3, "0")}`,
    "body-count",
    `${count} separated dynamic bodies for broad-phase scaling`,
    bodies,
    120,
    [0, 0],
  )
}

function collisionFixture(): PhysicsFixture {
  const next = random(0x434f454e)
  const bodies = Array.from({ length: 128 }, (_, index) => {
    const column = index % 16
    const row = Math.floor(index / 16)
    return body(
      `dense-${String(index).padStart(3, "0")}`,
      [120 + column * 17 + next() * 1.5, 100 + row * 17 + next() * 1.5],
      {
        shape: index % 4 === 0 ? "circle" : "box",
        size: [22, 22],
        mass: 0.5 + next() * 2,
        restitution: 0.1 + next() * 0.5,
      },
    )
  })
  return fixture(
    "collision-dense-128",
    "collision-density",
    "128 deliberately overlapping mixed-shape bodies",
    bodies,
    180,
    [0, 180],
  )
}

function distanceJointFixture(): PhysicsFixture {
  const bodies = [body("anchor", [160, 80], { isStatic: true, mass: 0, size: [18, 18] })]
  const joints: PhysicsFixtureJoint[] = []
  for (let index = 0; index < 16; index++) {
    const id = `link-${String(index).padStart(2, "0")}`
    bodies.push(body(id, [160 + (index + 1) * 28, 80], { size: [24, 12], angle: 0 }))
    joints.push({
      id: `distance-${String(index).padStart(2, "0")}`,
      type: "distance",
      bodyA: index === 0 ? "anchor" : `link-${String(index - 1).padStart(2, "0")}`,
      bodyB: id,
      anchorA: [14, 0],
      anchorB: [-14, 0],
      restLength: 28,
      stiffness: 0.9,
      damping: 0.1,
    })
  }
  return fixture(
    "joints-distance-chain-16",
    "joints",
    "One anchored chain with 16 distance constraints",
    bodies,
    240,
    [0, 240],
    joints,
  )
}

function revoluteJointFixture(): PhysicsFixture {
  const bodies = [body("pivot", [320, 100], { isStatic: true, mass: 0 })]
  const joints: PhysicsFixtureJoint[] = []
  for (let index = 0; index < 8; index++) {
    const id = `pendulum-${index}`
    bodies.push(
      body(id, [320 + (index + 1) * 34, 100 + index * 8], {
        size: [60, 12],
        angle: 0.12 * index,
        angularVelocity: 0,
        mass: 1.25,
      }),
    )
    joints.push({
      id: `hinge-${index}`,
      type: "revolute",
      bodyA: index === 0 ? "pivot" : `pendulum-${index - 1}`,
      bodyB: id,
      anchorA: [30, 0],
      anchorB: [-30, 0],
      lowerLimit: -0.75,
      upperLimit: 0.75,
      motorSpeed: 0,
      maxMotorForce: 0,
    })
  }
  return fixture(
    "joints-revolute-chain-08",
    "joints",
    "Eight-link pendulum chain with revolute joints and angular limits",
    bodies,
    240,
    [0, 360],
    joints,
  )
}

function snapshotReplayFixture(): PhysicsFixture {
  const next = random(0x51a9e)
  const bodies = Array.from({ length: 12 }, (_, index) =>
    body(`replay-${String(index).padStart(2, "0")}`, [80 + (index % 4) * 54, 60 + Math.floor(index / 4) * 52], {
      shape: index % 2 === 0 ? "circle" : "box",
      size: [18 + (index % 3) * 3, 18 + (index % 3) * 3],
      mass: 0.75 + next() * 1.5,
      velocity: [(next() - 0.5) * 70, (next() - 0.5) * 55],
      restitution: 0.1 + next() * 0.3,
    }),
  )
  return fixture(
    "snapshot-replay-mixed-012",
    "snapshot-replay",
    "Seeded 12-body scene with a deterministic impulse log and five checkpoints",
    bodies,
    240,
    [0, 240],
    [],
    [
      { step: 30, type: "impulse", bodyId: "replay-00", impulse: [12, -8] },
      { step: 90, type: "impulse", bodyId: "replay-07", impulse: [-6, 15] },
      { step: 150, type: "impulse", bodyId: "replay-11", impulse: [8, 4] },
    ],
    [0, 60, 120, 180, 240],
  )
}

function fixture(
  id: string,
  category: PhysicsFixture["category"],
  description: string,
  bodies: PhysicsFixtureBody[],
  durationSteps: number,
  gravity: Vec2,
  joints: PhysicsFixtureJoint[] = [],
  inputLog: PhysicsFixture["inputLog"] = [],
  snapshotSteps: number[] = [0, Math.floor(durationSteps / 2), durationSteps],
): PhysicsFixture {
  return {
    schemaVersion: 1,
    id,
    category,
    description,
    coordinateSystem: "stage-pixels-y-down",
    unitScale: { pixelsPerMeter: 100 },
    fixedTimeStepSeconds: 1 / 60,
    durationSteps,
    gravity,
    bodies,
    joints,
    inputLog,
    snapshots: snapshotSteps.map((completedSteps) => ({ id: `${id}-step-${completedSteps}`, completedSteps })),
  }
}

export function createPhysicsFixtures(): PhysicsFixture[] {
  return [
    bodyCountFixture(16),
    bodyCountFixture(64),
    bodyCountFixture(256),
    bodyCountFixture(512),
    collisionFixture(),
    distanceJointFixture(),
    revoluteJointFixture(),
    snapshotReplayFixture(),
  ]
}
