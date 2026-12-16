import type { SceneNodeAddressMapV2 } from "./scene-graph-v2-addresses"
import type { SceneV2 } from "./types-v2"
import {
  finiteNumber,
  PHYSICS_ID_V2,
  validTuple,
  validateColliderMaterialV2,
  validateJointBodiesV2,
  validateNodeAddressV2,
} from "./validate-physics-v2-utils"

function validateAxis(axis: unknown, label: string, issues: string[]) {
  if (!validTuple(axis, 3) || Math.abs(Math.hypot(...(axis as number[])) - 1) > 0.001)
    issues.push(label + " axis must be a normalized Vec3")
}

function validateConvexHull(vertices: unknown, label: string, issues: string[]) {
  if (
    !Array.isArray(vertices) ||
    vertices.length < 4 ||
    vertices.length > 64 ||
    !vertices.every((point) => validTuple(point, 3))
  ) {
    issues.push(label + " convex hull requires 4 to 64 finite Vec3 vertices")
    return
  }

  const points = vertices as number[][]
  const unique = new Set(points.map((point) => point.map((value) => value.toFixed(8)).join(",")))
  if (unique.size !== points.length) issues.push(label + " convex hull vertices must be unique")

  const origin = points[0]
  let basisA: number[] | undefined
  let basisB: number[] | undefined
  let hasVolume = false
  const subtract = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const cross = (a: number[], b: number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  for (const point of points.slice(1)) {
    const delta = subtract(point, origin)
    if (!basisA && Math.hypot(...delta) > 1e-8) {
      basisA = delta
      continue
    }
    if (basisA && !basisB && Math.hypot(...cross(basisA, delta)) > 1e-8) {
      basisB = delta
      continue
    }
    if (basisA && basisB && Math.abs(dot(cross(basisA, basisB), delta)) > 1e-8) {
      hasVolume = true
      break
    }
  }
  if (!hasVolume) issues.push(label + " convex hull vertices must span a non-zero 3D volume")
}

function validateCollider3D(raw: unknown, label: string, issues: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    issues.push(label + " must be an object")
    return
  }
  const collider = raw as Record<string, unknown>
  validateColliderMaterialV2(collider, label, issues)
  if (typeof collider.id !== "string" || !PHYSICS_ID_V2.test(collider.id)) issues.push(label + " has an invalid id")
  if (collider.localPosition !== undefined && !validTuple(collider.localPosition, 3))
    issues.push(label + " localPosition must be a finite Vec3")
  if (collider.localRotation !== undefined && !validTuple(collider.localRotation, 3))
    issues.push(label + " localRotation must be a finite Vec3")
  switch (collider.shape) {
    case "sphere":
      if (!finiteNumber(collider.radius, 0.001, 100_000)) issues.push(label + " radius must be positive and bounded")
      break
    case "cuboid":
      if (!validTuple(collider.halfExtents, 3) || (collider.halfExtents as number[]).some((value) => value <= 0))
        issues.push(label + " halfExtents must be positive finite values")
      break
    case "capsule":
    case "cylinder":
    case "cone":
      if (!finiteNumber(collider.radius, 0.001, 100_000) || !finiteNumber(collider.halfHeight, 0.001, 100_000))
        issues.push(label + " radius and halfHeight must be positive and bounded")
      break
    case "convex-hull":
      validateConvexHull(collider.vertices, label, issues)
      break
    default:
      issues.push(label + " has an unsupported 3D collider shape")
  }
}

function validateJoint3D(raw: unknown, bodyIds: Set<string>, label: string, issues: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    issues.push(label + " must be an object")
    return
  }
  const joint = raw as Record<string, unknown>
  if (typeof joint.id !== "string" || !PHYSICS_ID_V2.test(joint.id)) issues.push(label + " has an invalid id")
  validateJointBodiesV2(joint.bodyA, joint.bodyB, bodyIds, label, issues)
  for (const anchor of [joint.anchorA, joint.anchorB])
    if (anchor !== undefined && !validTuple(anchor, 3)) issues.push(label + " anchors must be finite Vec3 values")
  if (joint.collideConnected !== undefined && typeof joint.collideConnected !== "boolean")
    issues.push(label + " collideConnected must be boolean")
  if (joint.type === "fixed") {
    for (const rotation of [joint.frameRotationA, joint.frameRotationB])
      if (rotation !== undefined && !validTuple(rotation, 3))
        issues.push(label + " frame rotations must be finite Vec3 values")
  } else if (joint.type === "spherical") {
    if (joint.limits !== undefined) {
      const limits = joint.limits as Record<string, unknown> | null
      if (!limits || !finiteNumber(limits.coneAngle, 0, Math.PI))
        issues.push(label + " coneAngle must be between 0 and pi radians")
    }
  } else if (joint.type === "revolute" || joint.type === "prismatic") {
    validateAxis(joint.axis, label, issues)
    if (joint.limits !== undefined) {
      const limits = joint.limits as Record<string, unknown> | null
      if (!limits || !finiteNumber(limits.lower) || !finiteNumber(limits.upper) || limits.lower >= limits.upper)
        issues.push(label + " lower joint limit must be less than upper")
    }
    if (joint.motor !== undefined) {
      const motor = joint.motor as Record<string, unknown> | null
      const force = motor ? (joint.type === "revolute" ? motor.maxTorque : motor.maxForce) : undefined
      if (!motor || !finiteNumber(motor.speed, -100_000, 100_000) || !finiteNumber(force, 0, 1_000_000))
        issues.push(label + " motor speed/maximum force is invalid")
    }
  } else if (joint.type === "rope") {
    if (!finiteNumber(joint.maxLength, 0.001, 1_000_000)) issues.push(label + " maxLength must be positive")
  } else if (joint.type === "spring") {
    if (!finiteNumber(joint.restLength, 0.001, 1_000_000)) issues.push(label + " restLength must be positive")
    if (!finiteNumber(joint.stiffness, 0, 1_000_000) || !finiteNumber(joint.damping, 0, 1_000_000))
      issues.push(label + " stiffness/damping must be non-negative and bounded")
  } else {
    issues.push(label + " has an unsupported 3D joint type")
  }
}

export function validatePhysics3DV2(scene: SceneV2, nodes: SceneNodeAddressMapV2, issues: string[]) {
  const world = scene.physics3d
  if (world === undefined) return
  if (!world || typeof world !== "object" || Array.isArray(world)) {
    issues.push("scene " + scene.id + " 3D physics world must be an object")
    return
  }
  if (world.gravity !== undefined && !validTuple(world.gravity, 3, 100_000))
    issues.push("scene " + scene.id + " 3D gravity must be a finite Vec3")
  if (!finiteNumber(world.worldUnitsPerMeter, 0.001, 1_000))
    issues.push("scene " + scene.id + " worldUnitsPerMeter must be between 0.001 and 1000")
  const bounds = world.bounds
  if (bounds !== undefined) {
    if (!bounds || !validTuple(bounds.min, 3) || !validTuple(bounds.max, 3)) {
      issues.push("scene " + scene.id + " 3D physics bounds must contain finite Vec3 min/max values")
    } else if (bounds.min.some((value, index) => value >= bounds.max[index]!)) {
      issues.push("scene " + scene.id + " 3D physics bounds min must be below max on every axis")
    }
  }
  if (world.fixedTimeStepSeconds !== 1 / 60)
    issues.push("scene " + scene.id + " 3D physics step must be exactly 1/60 second")
  if (world.substeps !== undefined && (!Number.isInteger(world.substeps) || !finiteNumber(world.substeps, 1, 8)))
    issues.push("scene " + scene.id + " 3D substeps must be an integer from 1 to 8")
  if (!Array.isArray(world.bodies)) {
    issues.push("scene " + scene.id + " 3D physics bodies must be an array")
    return
  }
  if (world.bodies.length > 64) issues.push("scene " + scene.id + " exceeds 64 3D physics bodies")
  const bodyIds = new Set<string>()
  const bodyNodes = new Set<string>()
  let colliderCount = 0
  for (const body of world.bodies) {
    const label = "scene " + scene.id + " 3D body"
    if (!body || typeof body !== "object") {
      issues.push(label + " must be an object")
      continue
    }
    if (typeof body.id !== "string" || !PHYSICS_ID_V2.test(body.id)) issues.push(label + " has an invalid id")
    if (bodyIds.has(body.id)) issues.push(label + " has duplicate id " + body.id)
    bodyIds.add(body.id)
    const targetNode = validateNodeAddressV2(body.node, scene.id, nodes, label, issues)
    if (targetNode && targetNode.kind !== "mesh3d") issues.push(label + " must attach to a mesh3d node")
    const path = body.node && Array.isArray(body.node.path) ? body.node.path.join("/") : ""
    if (bodyNodes.has(path)) issues.push(label + " duplicates a physics body for the same node address")
    bodyNodes.add(path)
    if (!["dynamic", "static", "kinematic"].includes(body.mode))
      issues.push(label + " mode must be dynamic, static or kinematic")
    for (const vector of [body.position, body.rotation, body.linearVelocity, body.angularVelocity])
      if (vector !== undefined && !validTuple(vector, 3, 100_000))
        issues.push(label + " pose/velocity values must be finite Vec3 values")
    if (body.mass !== undefined && !finiteNumber(body.mass, 0.001, 1_000_000))
      issues.push(label + " mass must be positive and bounded")
    if (
      body.mode === "dynamic" &&
      body.mass === undefined &&
      (!Array.isArray(body.colliders) ||
        !body.colliders.some((collider) => finiteNumber(collider?.density, 0.000001, 100_000)))
    )
      issues.push(label + " dynamic mass needs a mass override or positive collider density")
    for (const [key, max] of [
      ["linearDamping", 100],
      ["angularDamping", 100],
      ["gravityScale", 100],
    ] as const) {
      const value = body[key]
      if (value !== undefined && !finiteNumber(value, key === "gravityScale" ? -100 : 0, max))
        issues.push(label + " " + key + " is outside its allowed range")
    }
    if (body.ccd !== undefined && typeof body.ccd !== "boolean") issues.push(label + " ccd must be boolean")
    if (body.allowSleep !== undefined && typeof body.allowSleep !== "boolean")
      issues.push(label + " allowSleep must be boolean")
    if (!Array.isArray(body.colliders) || body.colliders.length < 1 || body.colliders.length > 16) {
      issues.push(label + " must contain 1 to 16 colliders")
      continue
    }
    const colliderIds = new Set<string>()
    for (const collider of body.colliders) {
      colliderCount++
      if (collider && typeof collider.id === "string") {
        if (colliderIds.has(collider.id)) issues.push(label + " has duplicate collider id " + collider.id)
        colliderIds.add(collider.id)
      }
      validateCollider3D(collider, label + " collider", issues)
    }
  }
  if (colliderCount > 512) issues.push("scene " + scene.id + " exceeds 512 3D colliders")
  if (!Array.isArray(world.joints)) {
    issues.push("scene " + scene.id + " 3D joints must be an array")
    return
  }
  if (world.joints.length > 128) issues.push("scene " + scene.id + " exceeds 128 3D joints")
  const jointIds = new Set<string>()
  for (const joint of world.joints) {
    const label = "scene " + scene.id + " 3D joint"
    if (joint && typeof joint.id === "string") {
      if (jointIds.has(joint.id)) issues.push(label + " has duplicate id " + joint.id)
      jointIds.add(joint.id)
    }
    validateJoint3D(joint, bodyIds, label, issues)
  }
}
