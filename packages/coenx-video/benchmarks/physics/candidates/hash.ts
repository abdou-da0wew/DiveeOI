import { createHash } from "node:crypto"
import type { PhysicsState } from "./types"

export function hashStates(states: PhysicsState[]) {
  return createHash("sha256").update(JSON.stringify(states)).digest("hex")
}

export function percentile(values: number[], percent: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(percent * sorted.length) - 1))
  return sorted[index]
}
