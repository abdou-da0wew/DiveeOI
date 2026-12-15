export type Vec2 = readonly [number, number]

export type PhysicsFixtureBody = {
  id: string
  shape: "box" | "circle"
  position: Vec2
  velocity: Vec2
  size: Vec2
  mass: number
  isStatic?: boolean
  restitution?: number
  friction?: number
  angle?: number
  angularVelocity?: number
}

export type PhysicsFixtureJoint = {
  id: string
  type: "distance" | "revolute" | "prismatic" | "weld" | "rope" | "gear"
  bodyA: string
  bodyB: string
  anchorA?: Vec2
  anchorB?: Vec2
  axis?: Vec2
  restLength?: number
  minLength?: number
  maxLength?: number
  frequencyHz?: number
  dampingRatio?: number
  lowerLimit?: number
  upperLimit?: number
  motorSpeed?: number
  maxMotorForce?: number
}

export type PhysicsFixtureInput = {
  step: number
  type: "impulse"
  bodyId: string
  impulse: Vec2
}

export type PhysicsFixtureSnapshot = {
  id: string
  completedSteps: number
}

export type PhysicsFixture = {
  schemaVersion: 1
  id: string
  category: "body-count" | "collision-density" | "joints" | "snapshot-replay"
  description: string
  coordinateSystem: "stage-pixels-y-down"
  unitScale: { pixelsPerMeter: number }
  fixedTimeStepSeconds: number
  durationSteps: number
  gravity: Vec2
  bodies: PhysicsFixtureBody[]
  joints: PhysicsFixtureJoint[]
  inputLog: PhysicsFixtureInput[]
  snapshots: PhysicsFixtureSnapshot[]
}

export type PhysicsFixtureManifest = {
  schemaVersion: 1
  generator: string
  scenarioCount: number
  scenarios: Array<{
    id: string
    category: PhysicsFixture["category"]
    bodyCount: number
    jointCount: number
    sha256: string
  }>
}
