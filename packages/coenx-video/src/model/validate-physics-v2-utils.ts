import type { NodeAddressV2 } from "./types-v2"
import type { SceneNodeAddressMapV2 } from "./scene-graph-v2-addresses"
import { resolveSceneNodeAddressV2 } from "./scene-graph-v2-addresses"

export const PHYSICS_ID_V2 = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/

export function finiteNumber(value: unknown, min = -1_000_000, max = 1_000_000): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
}

export function validTuple(value: unknown, dimensions: 2 | 3, max = 1_000_000) {
  return Array.isArray(value) && value.length === dimensions && value.every((item) => finiteNumber(item, -max, max))
}

export function validateNodeAddressV2(
  address: NodeAddressV2,
  sceneId: string,
  nodes: SceneNodeAddressMapV2,
  label: string,
  issues: string[],
) {
  const resolved = resolveSceneNodeAddressV2(address, sceneId, nodes)
  if (!resolved) issues.push(label + " references a missing or cross-scene node address")
  return resolved
}

export function validateCollisionFilterV2(filter: unknown, label: string, issues: string[]) {
  if (filter === undefined) return
  if (!filter || typeof filter !== "object" || Array.isArray(filter)) {
    issues.push(label + " collision filter must be an object")
    return
  }
  const value = filter as Record<string, unknown>
  for (const key of ["categoryBits", "maskBits"] as const) {
    const field = value[key]
    if (field !== undefined && (!Number.isInteger(field) || !finiteNumber(field, 0, 65_535)))
      issues.push(label + " " + key + " must be a 16-bit unsigned integer")
  }
  if (
    value.groupIndex !== undefined &&
    (!Number.isInteger(value.groupIndex) || !finiteNumber(value.groupIndex, -32_768, 32_767))
  )
    issues.push(label + " groupIndex must be a signed 16-bit integer")
}

export function validateColliderMaterialV2(value: unknown, label: string, issues: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    issues.push(label + " collider must be an object")
    return
  }
  const collider = value as Record<string, unknown>
  for (const [key, min, max] of [
    ["density", 0, 100_000],
    ["friction", 0, 10],
    ["restitution", 0, 1],
    ["restitutionThreshold", 0, 100_000],
  ] as const) {
    const field = collider[key]
    if (field !== undefined && !finiteNumber(field, min, max))
      issues.push(label + " " + key + " is outside its allowed range")
  }
  if (collider.sensor !== undefined && typeof collider.sensor !== "boolean")
    issues.push(label + " sensor must be boolean")
  validateCollisionFilterV2(collider.filter, label, issues)
}

export function validateJointBodiesV2(
  bodyA: unknown,
  bodyB: unknown,
  bodyIds: Set<string>,
  label: string,
  issues: string[],
) {
  if (typeof bodyA !== "string" || !bodyIds.has(bodyA)) issues.push(label + " references missing bodyA")
  if (typeof bodyB !== "string" || !bodyIds.has(bodyB)) issues.push(label + " references missing bodyB")
  if (typeof bodyA === "string" && bodyA === bodyB) issues.push(label + " cannot connect a body to itself")
}
