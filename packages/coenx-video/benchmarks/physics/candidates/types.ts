import type { PhysicsFixture } from "../fixture-types"

export type PhysicsState = {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  angle?: number
  angularVelocity?: number
}

export type CandidateRun = {
  engine: string
  version: string
  fixtureId: string
  bodyCount: number
  jointCount: number
  steps: number
  setupMs: number
  elapsedMs: number
  stepLatencyMs: number[]
  snapshotBytes: number[]
  snapshotCaptureMs: number[]
  snapshotRestoreMs: number[]
  snapshotRestore: {
    native: boolean
    tested: boolean
    matchesCheckpoint: boolean | null
    checkpointStep: number | null
  }
  stateHash: string
  statesAtCheckpoints: Array<{ step: number; hash: string }>
  capabilities: {
    circles: boolean
    boxes: boolean
    distanceJoints: boolean
    revoluteJoints: boolean
    determinism: "cross-platform" | "same-runtime" | "not-guaranteed"
    nativeSnapshotRestore: boolean
  }
  notes: string[]
}

export type CandidateAdapter = {
  id: string
  version: string
  capabilities: CandidateRun["capabilities"]
  initialize?(): Promise<void>
  run(
    fixture: PhysicsFixture,
  ): Promise<
    Omit<CandidateRun, "engine" | "version" | "fixtureId" | "bodyCount" | "jointCount" | "steps" | "capabilities">
  >
}
