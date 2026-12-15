import type { SceneNodeAddressMapV2 } from "./scene-graph-v2-addresses"
import type { SceneV2 } from "./types-v2"
import { validateCollider2D } from "./validate-collider2d-v2"
import {
  finiteNumber,
  PHYSICS_ID_V2,
  validTuple,
  validateJointBodiesV2,
  validateNodeAddressV2,
} from "./validate-physics-v2-utils"

function validateJoint2D(raw: unknown, bodyIds: Set<string>, label: string, issues: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    issues.push(label + " must be an object")
    return
  }
  const joint = raw as Record<string, unknown>
  if (typeof joint.id !== "string" || !PHYSICS_ID_V2.test(joint.id)) issues.push(label + " has an invalid id")
  validateJointBodiesV2(joint.bodyA, joint.bodyB, bodyIds, label, issues)
  if (joint.collideConnected !== undefined && typeof joint.collideConnected !== "boolean")
    issues.push(label + " collideConnected must be boolean")
  for (const anchor of [joint.anchorA, joint.anchorB])
    if (anchor !== undefined && !validTuple(anchor, 2)) issues.push(label + " anchors must be finite Vec2 values")

  const limits = joint.limits
  if (limits !== undefined) {
    if (!limits || typeof limits !== "object" || Array.isArray(limits)) issues.push(label + " limits must be an object")
    else {
      const value = limits as Record<string, unknown>
      if (!finiteNumber(value.lower) || !finiteNumber(value.upper) || value.lower >= value.upper)
        issues.push(label + " lower joint limit must be less than upper")
    }
  }

  if (joint.type === "distance") {
    if (!finiteNumber(joint.restLength, 0.001, 1_000_000)) issues.push(label + " restLength must be positive")
    if (joint.minLength !== undefined && !finiteNumber(joint.minLength, 0, 1_000_000))
      issues.push(label + " minLength is invalid")
    if (joint.maxLength !== undefined && !finiteNumber(joint.maxLength, 0.001, 1_000_000))
      issues.push(label + " maxLength is invalid")
    if (finiteNumber(joint.minLength, 0, 1_000_000) && finiteNumber(joint.maxLength, 0.001, 1_000_000)) {
      if (joint.minLength > joint.maxLength) issues.push(label + " minLength cannot exceed maxLength")
      if (finiteNumber(joint.restLength) && (joint.restLength < joint.minLength || joint.restLength > joint.maxLength))
        issues.push(label + " restLength must lie within the configured length limits")
    }
    for (const key of ["frequencyHz", "dampingRatio"] as const) {
      const value = joint[key]
      if (value !== undefined && !finiteNumber(value, 0, key === "frequencyHz" ? 120 : 2))
        issues.push(label + " " + key + " is outside its allowed range")
    }
  } else if (joint.type === "revolute") {
    if (joint.referenceAngle !== undefined && !finiteNumber(joint.referenceAngle, -36_000, 36_000))
      issues.push(label + " referenceAngle is invalid")
    validateMotor(joint.motor, "maxTorque", label, issues)
  } else if (joint.type === "prismatic" || joint.type === "wheel") {
    if (
      joint.type === "prismatic" &&
      joint.referenceAngle !== undefined &&
      !finiteNumber(joint.referenceAngle, -36_000, 36_000)
    )
      issues.push(label + " referenceAngle is invalid")
    if (!validTuple(joint.axis, 2) || Math.abs(Math.hypot(...(joint.axis as number[])) - 1) > 0.001)
      issues.push(label + " axis must be a normalized Vec2")
    if (joint.type === "prismatic") validateMotor(joint.motor, "maxForce", label, issues)
    else {
      validateMotor(joint.motor, "maxTorque", label, issues)
      for (const key of ["frequencyHz", "dampingRatio"] as const) {
        const value = joint[key]
        if (value !== undefined && !finiteNumber(value, 0, key === "frequencyHz" ? 120 : 2))
          issues.push(label + " " + key + " is outside its allowed range")
      }
    }
  } else if (joint.type === "weld") {
    if (joint.referenceAngle !== undefined && !finiteNumber(joint.referenceAngle, -36_000, 36_000))
      issues.push(label + " referenceAngle is invalid")
    for (const key of ["frequencyHz", "dampingRatio"] as const) {
      const value = joint[key]
      if (value !== undefined && !finiteNumber(value, 0, key === "frequencyHz" ? 120 : 2))
        issues.push(label + " " + key + " is outside its allowed range")
    }
  } else if (joint.type === "motor") {
    if (joint.linearOffset !== undefined && !validTuple(joint.linearOffset, 2))
      issues.push(label + " linearOffset must be a finite Vec2")
    if (joint.angularOffset !== undefined && !finiteNumber(joint.angularOffset, -36_000, 36_000))
      issues.push(label + " angularOffset is invalid")
    if (!finiteNumber(joint.maxForce, 0, 1_000_000) || !finiteNumber(joint.maxTorque, 0, 1_000_000))
      issues.push(label + " maxForce/maxTorque must be non-negative and bounded")
    if (joint.correctionFactor !== undefined && !finiteNumber(joint.correctionFactor, 0, 1))
      issues.push(label + " correctionFactor must be between 0 and 1")
  } else {
    issues.push(label + " has an unsupported 2D joint type")
  }
}

function validateMotor(raw: unknown, forceKey: "maxForce" | "maxTorque", label: string, issues: string[]) {
  if (raw === undefined) return
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    issues.push(label + " motor must be an object")
    return
  }
  const motor = raw as Record<string, unknown>
  if (!finiteNumber(motor.speed, -100_000, 100_000) || !finiteNumber(motor[forceKey], 0, 1_000_000))
    issues.push(label + " motor speed/maximum force is invalid")
}

export function validatePhysics2DV2(scene: SceneV2, nodes: SceneNodeAddressMapV2, issues: string[]) {
  const world = scene.physics
  if (world === undefined) return
  if (!world || typeof world !== "object" || Array.isArray(world)) {
    issues.push("scene " + scene.id + " 2D physics world must be an object")
    return
  }
  if (!finiteNumber(world.stageUnitsPerMeter, 0.001, 1_000))
    issues.push("scene " + scene.id + " stageUnitsPerMeter must be 0.001..1000")
  if (world.fixedTimeStepSeconds !== 1 / 60)
    issues.push("scene " + scene.id + " 2D physics step must be exactly 1/60 second")
  for (const [key, max] of [
    ["velocityIterations", 64],
    ["positionIterations", 64],
    ["substeps", 8],
  ] as const) {
    const value = world[key]
    if (value !== undefined && (!Number.isInteger(value) || !finiteNumber(value, 1, max)))
      issues.push("scene " + scene.id + " " + key + " must be an integer from 1 to " + max)
  }
  if (world.gravity !== undefined && !validTuple(world.gravity, 2, 100_000))
    issues.push("scene " + scene.id + " 2D gravity must be a finite Vec2")
  for (const key of ["allowSleep", "continuousCollision"] as const)
    if (world[key] !== undefined && typeof world[key] !== "boolean")
      issues.push("scene " + scene.id + " " + key + " must be boolean")
  if (!Array.isArray(world.bodies)) {
    issues.push("scene " + scene.id + " 2D physics bodies must be an array")
    return
  }
  if (world.bodies.length > 500) issues.push("scene " + scene.id + " exceeds 500 2D physics bodies")
  const bodyIds = new Set<string>()
  const bodyNodes = new Set<string>()
  let colliderCount = 0
  for (const body of world.bodies) {
    const label = "scene " + scene.id + " 2D body"
    if (!body || typeof body !== "object") {
      issues.push(label + " must be an object")
      continue
    }
    if (typeof body.id !== "string" || !PHYSICS_ID_V2.test(body.id)) issues.push(label + " has an invalid id")
    if (bodyIds.has(body.id)) issues.push(label + " has duplicate id " + body.id)
    bodyIds.add(body.id)
    validateNodeAddressV2(body.node, scene.id, nodes, label, issues)
    const path = body.node && Array.isArray(body.node.path) ? body.node.path.join("/") : ""
    if (bodyNodes.has(path)) issues.push(label + " duplicates a physics body for the same node address")
    bodyNodes.add(path)
    if (!["dynamic", "static", "kinematic"].includes(body.mode))
      issues.push(label + " mode must be dynamic, static or kinematic")
    if (body.position !== undefined && !validTuple(body.position, 2))
      issues.push(label + " position must be a finite Vec2")
    if (body.linearVelocity !== undefined && !validTuple(body.linearVelocity, 2, 100_000))
      issues.push(label + " linearVelocity is invalid")
    if (body.angularVelocity !== undefined && !finiteNumber(body.angularVelocity, -100_000, 100_000))
      issues.push(label + " angularVelocity is invalid")
    for (const [key, max] of [
      ["linearDamping", 100],
      ["angularDamping", 100],
      ["gravityScale", 100],
    ] as const) {
      const value = body[key]
      if (value !== undefined && !finiteNumber(value, key === "gravityScale" ? -100 : 0, max))
        issues.push(label + " " + key + " is outside its allowed range")
    }
    if (body.mass !== undefined && !finiteNumber(body.mass, 0.001, 1_000_000))
      issues.push(label + " mass must be positive and bounded")
    if (
      body.mode === "dynamic" &&
      body.mass === undefined &&
      (!Array.isArray(body.colliders) ||
        !body.colliders.some((collider) => finiteNumber(collider?.density, 0.000001, 100_000)))
    )
      issues.push(label + " dynamic mass needs a mass override or positive collider density")
    for (const key of ["fixedRotation", "bullet", "allowSleep"] as const)
      if (body[key] !== undefined && typeof body[key] !== "boolean") issues.push(label + " " + key + " must be boolean")
    if (!Array.isArray(body.colliders) || body.colliders.length < 1 || body.colliders.length > 16) {
      issues.push(label + " must contain 1 to 16 colliders")
      continue
    }
    const colliderIds = new Set<string>()
    for (const collider of body.colliders) {
      colliderCount++
      const colliderLabel = label + " " + body.id + " collider"
      if (collider && typeof collider.id === "string") {
        if (colliderIds.has(collider.id)) issues.push(colliderLabel + " has duplicate id " + collider.id)
        colliderIds.add(collider.id)
      }
      validateCollider2D(collider, body.mode, colliderLabel, issues)
    }
  }
  if (colliderCount > 2_000) issues.push("scene " + scene.id + " exceeds 2000 2D colliders")
  if (!Array.isArray(world.joints)) {
    issues.push("scene " + scene.id + " 2D joints must be an array")
    return
  }
  if (world.joints.length > 1_000) issues.push("scene " + scene.id + " exceeds 1000 2D joints")
  const jointIds = new Set<string>()
  for (const joint of world.joints) {
    const label = "scene " + scene.id + " 2D joint"
    if (joint && typeof joint.id === "string") {
      if (jointIds.has(joint.id)) issues.push(label + " has duplicate id " + joint.id)
      jointIds.add(joint.id)
    }
    validateJoint2D(joint, bodyIds, label, issues)
  }
}
