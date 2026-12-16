import type { SceneConstraintV2 } from "./constraints-v2"
import type { SceneV2 } from "./types-v2"

export class ConstraintDependencyErrorV2 extends Error {
  constructor(readonly cycle: string[]) {
    super("constraint dependency cycle: " + cycle.join(" -> "))
    this.name = "ConstraintDependencyErrorV2"
  }
}

function addressKey(address: { path: string[] }) {
  return address.path.join("/")
}

function subjectPath(constraint: SceneConstraintV2) {
  return constraint.kind === "layout" ? addressKey(constraint.group) : addressKey(constraint.node)
}

function dependencyPath(constraint: SceneConstraintV2) {
  if (!("target" in constraint) || constraint.target.kind !== "node") return undefined
  return addressKey(constraint.target.address)
}

/**
 * Returns a deterministic dependency order for a scene's constraints.
 *
 * A target node is evaluated before the node that depends on it. Constraints
 * with the same subject are ordered by descending priority, then stable ID.
 * This is an ordering contract for the future solver; it does not solve or
 * mutate scene state.
 */
export function orderSceneConstraintsV2(scene: SceneV2): SceneConstraintV2[] {
  const constraints = scene.constraints ?? []
  const outgoing = new Map<string, Set<string>>()
  const indegree = new Map<string, number>()
  const bySubject = new Map<string, SceneConstraintV2[]>()

  const addNode = (key: string) => {
    if (!indegree.has(key)) {
      indegree.set(key, 0)
      outgoing.set(key, new Set())
    }
  }

  for (const constraint of constraints) {
    const subject = subjectPath(constraint)
    addNode(subject)
    const entries = bySubject.get(subject) ?? []
    entries.push(constraint)
    bySubject.set(subject, entries)

    const dependency = dependencyPath(constraint)
    if (!dependency) continue
    addNode(dependency)
    if (dependency === subject) throw new ConstraintDependencyErrorV2([subject, subject])
    const edges = outgoing.get(dependency)!
    if (!edges.has(subject)) {
      edges.add(subject)
      indegree.set(subject, indegree.get(subject)! + 1)
    }
  }

  const ready = [...indegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([key]) => key)
    .sort()
  const nodeOrder: string[] = []
  while (ready.length) {
    const current = ready.shift()!
    nodeOrder.push(current)
    for (const next of [...outgoing.get(current)!].sort()) {
      const degree = indegree.get(next)! - 1
      indegree.set(next, degree)
      if (degree === 0) {
        ready.push(next)
        ready.sort()
      }
    }
  }

  if (nodeOrder.length !== indegree.size) {
    const cycleNodes = [...indegree.entries()]
      .filter(([, degree]) => degree > 0)
      .map(([key]) => key)
      .sort()
    throw new ConstraintDependencyErrorV2(cycleNodes)
  }

  const rank = new Map(nodeOrder.map((key, index) => [key, index]))
  return [...constraints].sort((left, right) => {
    const leftSubject = subjectPath(left)
    const rightSubject = subjectPath(right)
    const nodeRank =
      (rank.get(leftSubject) ?? Number.MAX_SAFE_INTEGER) - (rank.get(rightSubject) ?? Number.MAX_SAFE_INTEGER)
    if (nodeRank !== 0) return nodeRank
    const priority = (right.priority ?? 0) - (left.priority ?? 0)
    if (priority !== 0) return priority
    return left.id.localeCompare(right.id)
  })
}
