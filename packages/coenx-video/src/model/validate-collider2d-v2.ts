import { finiteNumber, PHYSICS_ID_V2, validTuple, validateColliderMaterialV2 } from "./validate-physics-v2-utils"

function samePoint(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.000001
}

function segmentsIntersect(a: number[], b: number[], c: number[], d: number[]) {
  const orient = (p: number[], q: number[], r: number[]) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const onSegment = (p: number[], q: number[], r: number[]) =>
    q[0] >= Math.min(p[0], r[0]) - 1e-9 &&
    q[0] <= Math.max(p[0], r[0]) + 1e-9 &&
    q[1] >= Math.min(p[1], r[1]) - 1e-9 &&
    q[1] <= Math.max(p[1], r[1]) + 1e-9
  const abC = orient(a, b, c)
  const abD = orient(a, b, d)
  const cdA = orient(c, d, a)
  const cdB = orient(c, d, b)
  if (abC * abD < 0 && cdA * cdB < 0) return true
  return (
    (Math.abs(abC) <= 1e-9 && onSegment(a, c, b)) ||
    (Math.abs(abD) <= 1e-9 && onSegment(a, d, b)) ||
    (Math.abs(cdA) <= 1e-9 && onSegment(c, a, d)) ||
    (Math.abs(cdB) <= 1e-9 && onSegment(c, b, d))
  )
}

function validateChain(points: unknown, loop: boolean, label: string, issues: string[]) {
  if (
    !Array.isArray(points) ||
    points.length < (loop ? 3 : 2) ||
    points.length > 128 ||
    !points.every((point) => validTuple(point, 2))
  ) {
    issues.push(label + " chain requires 2 to 128 finite points (3 minimum when looped)")
    return
  }

  const vertices = points as number[][]
  const edgeCount = loop ? vertices.length : vertices.length - 1
  for (let index = 0; index < edgeCount; index++) {
    const next = (index + 1) % vertices.length
    if (Math.hypot(vertices[next][0] - vertices[index][0], vertices[next][1] - vertices[index][1]) < 0.01)
      issues.push(label + " chain edges must be at least 0.01 metres long")
  }

  for (let left = 0; left < edgeCount; left++) {
    const leftNext = (left + 1) % vertices.length
    for (let right = left + 1; right < edgeCount; right++) {
      const rightNext = (right + 1) % vertices.length
      const adjacent = right === left + 1 || (loop && left === 0 && right === edgeCount - 1)
      if (adjacent) continue
      if (segmentsIntersect(vertices[left], vertices[leftNext], vertices[right], vertices[rightNext]))
        issues.push(label + " chain must not self-intersect")
    }
  }
}

function validateConvexVertices(vertices: unknown, label: string, issues: string[]) {
  if (!Array.isArray(vertices) || vertices.length < 3 || vertices.length > 8) {
    issues.push(label + " polygon must contain 3 to 8 vertices")
    return
  }
  if (!vertices.every((point) => validTuple(point, 2))) {
    issues.push(label + " polygon vertices must be finite Vec2 values")
    return
  }
  let sign = 0
  let area = 0
  for (let index = 0; index < vertices.length; index++) {
    const a = vertices[index] as number[]
    const b = vertices[(index + 1) % vertices.length] as number[]
    const c = vertices[(index + 2) % vertices.length] as number[]
    if (samePoint(a, b)) issues.push(label + " polygon has a zero-length edge")
    area += a[0] * b[1] - b[0] * a[1]
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(cross) > 0.000001) {
      const nextSign = Math.sign(cross)
      if (sign !== 0 && sign !== nextSign) issues.push(label + " polygon must be convex and consistently wound")
      sign = nextSign
    }
  }
  if (Math.abs(area) < 0.000001 || sign === 0) issues.push(label + " polygon area must be non-zero")
}

export function validateCollider2D(raw: unknown, bodyMode: string, label: string, issues: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    issues.push(label + " must be an object")
    return
  }
  const collider = raw as Record<string, unknown>
  validateColliderMaterialV2(collider, label, issues)
  if (typeof collider.id !== "string" || !PHYSICS_ID_V2.test(collider.id)) issues.push(label + " has an invalid id")
  if (collider.localPosition !== undefined && !validTuple(collider.localPosition, 2))
    issues.push(label + " localPosition must be a finite Vec2")
  if (collider.localRotation !== undefined && !finiteNumber(collider.localRotation, -36_000, 36_000))
    issues.push(label + " localRotation is invalid")

  switch (collider.shape) {
    case "circle":
      if (!finiteNumber(collider.radius, 0.001, 16_384)) issues.push(label + " radius must be positive and bounded")
      break
    case "box":
      if (!validTuple(collider.halfExtents, 2) || (collider.halfExtents as number[]).some((value) => value <= 0))
        issues.push(label + " halfExtents must be positive finite values")
      break
    case "capsule":
      if (
        !validTuple(collider.pointA, 2) ||
        !validTuple(collider.pointB, 2) ||
        (Array.isArray(collider.pointA) &&
          Array.isArray(collider.pointB) &&
          samePoint(collider.pointA as number[], collider.pointB as number[]))
      )
        issues.push(label + " capsule endpoints must be distinct finite Vec2 values")
      if (!finiteNumber(collider.radius, 0.001, 16_384))
        issues.push(label + " capsule radius must be positive and bounded")
      break
    case "polygon":
      validateConvexVertices(collider.vertices, label, issues)
      break
    case "segment":
      if (
        !validTuple(collider.pointA, 2) ||
        !validTuple(collider.pointB, 2) ||
        (Array.isArray(collider.pointA) &&
          Array.isArray(collider.pointB) &&
          samePoint(collider.pointA as number[], collider.pointB as number[]))
      )
        issues.push(label + " segment endpoints must be distinct finite Vec2 values")
      break
    case "chain": {
      const loop = collider.loop === true
      if (collider.loop !== undefined && typeof collider.loop !== "boolean")
        issues.push(label + " loop must be boolean")
      validateChain(collider.points, loop, label, issues)
      break
    }
    default:
      issues.push(label + " has an unsupported 2D collider shape")
  }
  if (bodyMode !== "static" && collider.shape === "chain")
    issues.push(label + " chain colliders require a static body in the Box2D 3.3 profile")
}
