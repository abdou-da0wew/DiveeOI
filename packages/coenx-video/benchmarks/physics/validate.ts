import type { PhysicsFixture } from "./fixture-types"

export function validatePhysicsFixture(fixture: PhysicsFixture) {
  if (fixture.schemaVersion !== 1) throw new Error(`${fixture.id}: unsupported fixture schema`)
  if (!fixture.id || !fixture.bodies.length) throw new Error("Fixture ID and at least one body are required")
  if (fixture.durationSteps < 1 || !Number.isInteger(fixture.durationSteps))
    throw new Error(`${fixture.id}: invalid duration`)
  if (!(fixture.fixedTimeStepSeconds > 0) || !Number.isFinite(fixture.fixedTimeStepSeconds))
    throw new Error(`${fixture.id}: invalid fixed time step`)
  if (!(fixture.unitScale.pixelsPerMeter > 0)) throw new Error(`${fixture.id}: invalid unit scale`)

  const bodyIds = new Set<string>()
  for (const body of fixture.bodies) {
    if (!body.id || bodyIds.has(body.id)) throw new Error(`${fixture.id}: duplicate or empty body ID ${body.id}`)
    bodyIds.add(body.id)
    if (!(body.mass >= 0) || !Number.isFinite(body.mass)) throw new Error(`${fixture.id}/${body.id}: invalid mass`)
    if (body.isStatic && body.mass !== 0) throw new Error(`${fixture.id}/${body.id}: static body mass must be zero`)
    if (!body.isStatic && body.mass <= 0)
      throw new Error(`${fixture.id}/${body.id}: dynamic body mass must be positive`)
    if (body.size.some((value) => !(value > 0) || !Number.isFinite(value)))
      throw new Error(`${fixture.id}/${body.id}: size must be finite and positive`)
  }

  const jointIds = new Set<string>()
  for (const joint of fixture.joints) {
    if (!joint.id || jointIds.has(joint.id)) throw new Error(`${fixture.id}: duplicate or empty joint ID ${joint.id}`)
    jointIds.add(joint.id)
    if (!bodyIds.has(joint.bodyA) || !bodyIds.has(joint.bodyB) || joint.bodyA === joint.bodyB)
      throw new Error(`${fixture.id}/${joint.id}: joint body references are invalid`)
    if (joint.type === "distance" && !(joint.restLength! > 0))
      throw new Error(`${fixture.id}/${joint.id}: distance joint needs a positive rest length`)
  }

  let previousInputStep = -1
  for (const input of fixture.inputLog) {
    if (input.step < previousInputStep || input.step < 0 || input.step >= fixture.durationSteps)
      throw new Error(`${fixture.id}: inputs must be sorted and inside the simulation`)
    if (!bodyIds.has(input.bodyId)) throw new Error(`${fixture.id}: input references unknown body ${input.bodyId}`)
    previousInputStep = input.step
  }

  let previousSnapshotStep = -1
  for (const snapshot of fixture.snapshots) {
    if (snapshot.completedSteps <= previousSnapshotStep || snapshot.completedSteps > fixture.durationSteps)
      throw new Error(`${fixture.id}: snapshot checkpoints must be strictly increasing and in range`)
    previousSnapshotStep = snapshot.completedSteps
  }
  if (fixture.snapshots[0]?.completedSteps !== 0 || fixture.snapshots.at(-1)?.completedSteps !== fixture.durationSteps)
    throw new Error(`${fixture.id}: snapshots must include the initial and final states`)
}

export function validatePhysicsFixtures(fixtures: PhysicsFixture[]) {
  const ids = new Set<string>()
  for (const fixture of fixtures) {
    if (ids.has(fixture.id)) throw new Error(`Duplicate fixture ID: ${fixture.id}`)
    ids.add(fixture.id)
    validatePhysicsFixture(fixture)
  }
}
