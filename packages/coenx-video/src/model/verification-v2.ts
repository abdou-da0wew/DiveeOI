export type VerificationLifecycleV2 =
  | "draft"
  | "verifying"
  | "technically-verified"
  | "verified"
  | "published"
  | "failed"

export type VerificationCheckStageV2 =
  | "structural"
  | "semantic"
  | "capability"
  | "physics"
  | "render"
  | "input"
  | "accessibility"
  | "audio"
  | "security"
  | "editorial"
  | "publication"

export type VerificationCheckOutcomeV2 = "passed" | "failed" | "skipped" | "pending"

export interface VerificationCheckV2 {
  id: string
  stage: VerificationCheckStageV2
  required: boolean
  outcome: VerificationCheckOutcomeV2
  /** SHA-256 of the private check result/trace object in the verification store. */
  evidenceSha256?: string
  /** Opaque verification-store reference; never a filesystem path or public package name. */
  traceRef?: string
  reason?: string
}

export interface VerificationEngineBuildV2 {
  adapterId: string
  engineVersion: string
  buildFlavor?: string
  runtime: "browser-wasm" | "bun-wasm" | "rust-native" | "typescript"
  runtimeVersion?: string
  binarySha256?: string
}

export interface VerificationEnvironmentV2 {
  os: string
  architecture: string
  runtime: string
  runtimeVersion: string
  appVersion?: string
}

export interface VerificationTestSummaryV2 {
  total: number
  passed: number
  failed: number
  skipped: number
  durationMs: number
}

export interface VerificationPhysicsDiagnosticsV2 {
  stepCount: number
  bodyCount: number
  colliderCount: number
  jointCount: number
  contactCount?: number
  solverTimeMs?: number
  droppedSteps: number
  overBudget: boolean
  replaySha256?: string
}

/**
 * Private server-side verification record. It is stored outside composition
 * JSON and outside the public .coenx4 package, keyed to the exact artifact hash.
 * Never add this type to VideoCompositionV2 or the public package entry point.
 */
export interface PrivateVerificationRecordV2 {
  schemaVersion: 1
  visibility: "private"
  recordId: string
  artifactSha256: string
  compositionSha256: string
  compositionSchemaVersion: 2
  status: VerificationLifecycleV2
  createdAt: string
  updatedAt: string
  checks: VerificationCheckV2[]
  tests: VerificationTestSummaryV2
  environment: VerificationEnvironmentV2
  engines?: VerificationEngineBuildV2[]
  physics?: VerificationPhysicsDiagnosticsV2
}
