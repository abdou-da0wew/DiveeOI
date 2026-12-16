import { orderSceneConstraintsV2 } from "./constraint-order-v2"
import type { SceneNodeAddressMapV2 } from "./scene-graph-v2-addresses"
import { addressPathKeyV2, isGroupNodeV2 } from "./scene-graph-v2-addresses"
import { validateNodeAddressV2, finiteNumber, PHYSICS_ID_V2, validTuple } from "./validate-physics-v2-utils"
import type { NodeAddressV2, SceneV2 } from "./types-v2"

const MAX_CONSTRAINTS = 1_000

function validateTarget(
  target: unknown,
  subjectPath: string,
  scene: SceneV2,
  nodes: SceneNodeAddressMapV2,
  label: string,
  issues: string[],
) {
  if (!target || typeof target !== "object" || Array.isArray(target)) {
    issues.push(label + " target must be a node or world target")
    return
  }
  const value = target as Record<string, unknown>
  if (value.kind === "node") {
    const address = value.address as NodeAddressV2
    const resolved = validateNodeAddressV2(address, scene.id, nodes, label + " target", issues)
    if (resolved && addressPathKeyV2(address) === subjectPath) issues.push(label + " cannot target itself")
  } else if (value.kind === "world") {
    if (!validTuple(value.position, 2)) issues.push(label + " world target position must be a finite Vec2")
  } else {
    issues.push(label + " target kind is unsupported")
  }
}

function validateBase(constraint: Record<string, unknown>, label: string, issues: string[]) {
  if (typeof constraint.id !== "string" || !PHYSICS_ID_V2.test(constraint.id)) issues.push(label + " has an invalid id")
  if (constraint.enabled !== undefined && typeof constraint.enabled !== "boolean")
    issues.push(label + " enabled must be boolean")
  if (
    constraint.priority !== undefined &&
    (!Number.isInteger(constraint.priority) || !finiteNumber(constraint.priority, -1_000, 1_000))
  )
    issues.push(label + " priority must be an integer from -1000 to 1000")
}

export function validateSceneConstraintsV2(scene: SceneV2, nodes: SceneNodeAddressMapV2, issues: string[]) {
  const constraints = scene.constraints
  if (constraints === undefined) return
  if (!Array.isArray(constraints)) {
    issues.push("scene " + scene.id + " constraints must be an array")
    return
  }
  if (constraints.length > MAX_CONSTRAINTS)
    issues.push("scene " + scene.id + " exceeds " + MAX_CONSTRAINTS + " constraints")

  const ids = new Set<string>()
  for (const raw of constraints) {
    const label = "scene " + scene.id + " constraint"
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push(label + " must be an object")
      continue
    }
    const constraint = raw as unknown as Record<string, unknown>
    validateBase(constraint, label, issues)
    if (typeof constraint.id === "string") {
      if (ids.has(constraint.id)) issues.push("scene " + scene.id + " has duplicate constraint id " + constraint.id)
      ids.add(constraint.id)
    }

    const hasNode = constraint.node !== undefined
    const hasGroup = constraint.group !== undefined
    if (constraint.kind === "layout" ? !hasGroup || hasNode : !hasNode || hasGroup)
      issues.push(label + " must define exactly one subject address for its kind")
    let subjectPath = ""
    if (hasNode || hasGroup) {
      const address = (hasNode ? constraint.node : constraint.group) as NodeAddressV2
      const resolved = validateNodeAddressV2(address, scene.id, nodes, label, issues)
      if (Array.isArray(address?.path)) subjectPath = addressPathKeyV2(address)
      if (hasGroup && resolved && !isGroupNodeV2(resolved)) issues.push(label + " layout target must be a group node")
    }

    const targetNeeded = ["attach", "align", "follow", "look-at", "distance", "spring"].includes(
      String(constraint.kind),
    )
    if (targetNeeded) validateTarget(constraint.target, subjectPath, scene, nodes, label, issues)

    switch (constraint.kind) {
      case "attach":
        if (constraint.offset !== undefined && !validTuple(constraint.offset, 2))
          issues.push(label + " offset must be a finite Vec2")
        if (constraint.rotationOffset !== undefined && !finiteNumber(constraint.rotationOffset, -36_000, 36_000))
          issues.push(label + " rotationOffset is invalid")
        break
      case "align":
        if (constraint.axis !== "x" && constraint.axis !== "y") issues.push(label + " axis must be x or y")
        if (!["start", "center", "end"].includes(String(constraint.alignment)))
          issues.push(label + " alignment is invalid")
        if (constraint.offset !== undefined && !finiteNumber(constraint.offset))
          issues.push(label + " offset must be finite")
        break
      case "follow":
        if (constraint.offset !== undefined && !validTuple(constraint.offset, 2))
          issues.push(label + " offset must be a finite Vec2")
        if (constraint.smoothing !== undefined && !finiteNumber(constraint.smoothing, 0, 1))
          issues.push(label + " smoothing must be between 0 and 1")
        break
      case "pin":
        if (!validTuple(constraint.anchor, 2)) issues.push(label + " anchor must be a finite Vec2")
        if (constraint.localAnchor !== undefined && !validTuple(constraint.localAnchor, 2))
          issues.push(label + " localAnchor must be a finite Vec2")
        break
      case "look-at":
        if (constraint.angleOffset !== undefined && !finiteNumber(constraint.angleOffset, -36_000, 36_000))
          issues.push(label + " angleOffset is invalid")
        break
      case "distance":
        if (!finiteNumber(constraint.distance, 0.001, 1_000_000))
          issues.push(label + " distance must be positive and bounded")
        if (!["exact", "minimum", "maximum"].includes(String(constraint.mode)))
          issues.push(label + " distance mode is invalid")
        break
      case "spring":
        if (!finiteNumber(constraint.restLength, 0.001, 1_000_000))
          issues.push(label + " restLength must be positive and bounded")
        if (!finiteNumber(constraint.frequencyHz, 0.01, 120))
          issues.push(label + " frequencyHz must be between 0.01 and 120")
        if (!finiteNumber(constraint.dampingRatio, 0, 2)) issues.push(label + " dampingRatio must be between 0 and 2")
        break
      case "path-follow":
        if (
          typeof constraint.pathId !== "string" ||
          !scene.pathDefinitions?.some((path) => path.id === constraint.pathId)
        )
          issues.push(label + " references a missing path definition")
        if (!finiteNumber(constraint.progress, 0, 1)) issues.push(label + " progress must be between 0 and 1")
        if (constraint.orientation !== "fixed" && constraint.orientation !== "tangent")
          issues.push(label + " orientation is invalid")
        if (constraint.offset !== undefined && !validTuple(constraint.offset, 2))
          issues.push(label + " offset must be a finite Vec2")
        break
      case "layout":
        if (!["row", "column", "grid"].includes(String(constraint.mode))) issues.push(label + " layout mode is invalid")
        if (constraint.gap !== undefined && !finiteNumber(constraint.gap, 0, 10_000))
          issues.push(label + " gap must be between 0 and 10000")
        if (constraint.padding !== undefined && !finiteNumber(constraint.padding, 0, 10_000))
          issues.push(label + " padding must be between 0 and 10000")
        if (
          constraint.columns !== undefined &&
          (!Number.isInteger(constraint.columns) || !finiteNumber(constraint.columns, 1, 100))
        )
          issues.push(label + " columns must be an integer from 1 to 100")
        if (constraint.mode === "grid" && constraint.columns === undefined)
          issues.push(label + " grid layout requires columns")
        if (constraint.mode !== "grid" && constraint.columns !== undefined)
          issues.push(label + " columns are only valid for grid layout")
        if (
          constraint.alignment !== undefined &&
          !["start", "center", "end", "stretch"].includes(String(constraint.alignment))
        )
          issues.push(label + " alignment is invalid")
        break
      default:
        issues.push(label + " has an unsupported kind")
    }
  }

  try {
    orderSceneConstraintsV2(scene)
  } catch (error) {
    issues.push(error instanceof Error ? error.message : "constraint dependency ordering failed")
  }
}
