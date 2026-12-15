import type {
  PrivateVerificationRecordV2,
  VerificationCheckOutcomeV2,
  VerificationCheckStageV2,
  VerificationLifecycleV2,
} from "./verification-v2"

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,127}$/
const SHA256 = /^[a-f0-9]{64}$/
const TRACE_REF = /^[A-Za-z0-9_-]{8,160}$/
const STATUSES: VerificationLifecycleV2[] = [
  "draft",
  "verifying",
  "technically-verified",
  "verified",
  "published",
  "failed",
]
const STAGES: VerificationCheckStageV2[] = [
  "structural",
  "semantic",
  "capability",
  "physics",
  "render",
  "input",
  "accessibility",
  "audio",
  "security",
  "editorial",
  "publication",
]
const OUTCOMES: VerificationCheckOutcomeV2[] = ["passed", "failed", "skipped", "pending"]

function fail(message: string): never {
  throw new Error("Invalid private verification record: " + message)
}

function validDate(value: unknown) {
  if (typeof value !== "string" || value.length > 64) return false
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(value)
  if (!match) return false
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day) ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number(second) > 59 ||
    (offsetHour !== undefined && Number(offsetHour) > 23) ||
    (offsetMinute !== undefined && Number(offsetMinute) > 59)
  )
    return false
  return Number.isFinite(Date.parse(value))
}

function validHash(value: unknown) {
  return typeof value === "string" && SHA256.test(value)
}

function validateTestSummary(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("tests must be an object")
  const tests = value as Record<string, unknown>
  const counts = [tests.total, tests.passed, tests.failed, tests.skipped]
  if (!counts.every((count) => Number.isInteger(count) && Number(count) >= 0))
    fail("test counts must be non-negative integers")
  if (Number(tests.passed) + Number(tests.failed) + Number(tests.skipped) !== Number(tests.total))
    fail("test total must equal passed + failed + skipped")
  if (typeof tests.durationMs !== "number" || !Number.isFinite(tests.durationMs) || tests.durationMs < 0)
    fail("test durationMs must be finite and non-negative")
}

function validateChecks(value: unknown) {
  if (!Array.isArray(value) || value.length > 500) fail("checks must be an array with at most 500 entries")
  const ids = new Set<string>()
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("check must be an object")
    const check = raw as Record<string, unknown>
    if (typeof check.id !== "string" || !ID.test(check.id)) fail("check has an invalid id")
    if (ids.has(check.id)) fail("duplicate check id " + check.id)
    ids.add(check.id)
    if (!STAGES.includes(check.stage as VerificationCheckStageV2)) fail("check has an unsupported stage")
    if (!OUTCOMES.includes(check.outcome as VerificationCheckOutcomeV2)) fail("check has an unsupported outcome")
    if (typeof check.required !== "boolean") fail("check required flag must be boolean")
    if (check.evidenceSha256 !== undefined && !validHash(check.evidenceSha256)) fail("check evidence hash is invalid")
    if (check.traceRef !== undefined && (typeof check.traceRef !== "string" || !TRACE_REF.test(check.traceRef)))
      fail("check traceRef must be an opaque reference")
    if (
      (check.outcome === "passed" || check.outcome === "failed") &&
      check.evidenceSha256 === undefined &&
      check.traceRef === undefined
    )
      fail("completed checks require a private evidence hash or trace reference")
    if (check.outcome === "skipped" && (typeof check.reason !== "string" || check.reason.trim().length === 0))
      fail("skipped checks require a reason")
    if (check.reason !== undefined && (typeof check.reason !== "string" || check.reason.length > 2_000))
      fail("check reason is invalid or too long")
  }
  return value as Array<Record<string, unknown>>
}

function validateEnvironment(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("environment must be an object")
  const environment = value as Record<string, unknown>
  for (const key of ["os", "architecture", "runtime", "runtimeVersion"] as const)
    if (typeof environment[key] !== "string" || environment[key].length < 1 || environment[key].length > 128)
      fail("environment " + key + " is required and bounded")
  if (
    environment.appVersion !== undefined &&
    (typeof environment.appVersion !== "string" || environment.appVersion.length > 128)
  )
    fail("environment appVersion is invalid")
}

function validateEngines(value: unknown) {
  if (value === undefined) return
  if (!Array.isArray(value) || value.length > 16) fail("engines must contain at most 16 entries")
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("engine build must be an object")
    const engine = raw as Record<string, unknown>
    for (const key of ["adapterId", "engineVersion"] as const)
      if (typeof engine[key] !== "string" || engine[key].length < 1 || engine[key].length > 160)
        fail("engine " + key + " is required and bounded")
    if (!["browser-wasm", "bun-wasm", "rust-native", "typescript"].includes(String(engine.runtime)))
      fail("engine runtime is unsupported")
    if (engine.binarySha256 !== undefined && !validHash(engine.binarySha256)) fail("engine binarySha256 is invalid")
  }
}

function validatePhysicsDiagnostics(value: unknown) {
  if (value === undefined) return
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("physics diagnostics must be an object")
  const physics = value as Record<string, unknown>
  for (const key of ["stepCount", "bodyCount", "colliderCount", "jointCount", "droppedSteps"] as const)
    if (!Number.isInteger(physics[key]) || Number(physics[key]) < 0)
      fail("physics " + key + " must be a non-negative integer")
  if (Number(physics.bodyCount) > 1_000 || Number(physics.colliderCount) > 4_000 || Number(physics.jointCount) > 2_000)
    fail("physics diagnostics exceed recorded resource bounds")
  if (
    physics.contactCount !== undefined &&
    (!Number.isInteger(physics.contactCount) || Number(physics.contactCount) < 0)
  )
    fail("physics contactCount must be a non-negative integer")
  if (
    physics.solverTimeMs !== undefined &&
    (typeof physics.solverTimeMs !== "number" || !Number.isFinite(physics.solverTimeMs) || physics.solverTimeMs < 0)
  )
    fail("physics solverTimeMs must be finite and non-negative")
  if (typeof physics.overBudget !== "boolean") fail("physics overBudget must be boolean")
  if (physics.replaySha256 !== undefined && !validHash(physics.replaySha256)) fail("physics replaySha256 is invalid")
}

/**
 * Validates private verification-store data. It must never be serialized into
 * composition.json, the .coenx4 archive, or public package metadata.
 */
export function validatePrivateVerificationRecordV2(value: unknown): asserts value is PrivateVerificationRecordV2 {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("record must be an object")
  const record = value as Record<string, unknown>
  if (record.schemaVersion !== 1) fail("unsupported verification record schemaVersion")
  if (record.visibility !== "private") fail("record visibility must be private")
  if (typeof record.recordId !== "string" || !ID.test(record.recordId)) fail("recordId is invalid")
  if (!validHash(record.artifactSha256) || !validHash(record.compositionSha256))
    fail("artifact/composition SHA-256 hashes are required")
  if (record.compositionSchemaVersion !== 2) fail("compositionSchemaVersion must be 2")
  if (!STATUSES.includes(record.status as VerificationLifecycleV2)) fail("unsupported lifecycle status")
  if (!validDate(record.createdAt) || !validDate(record.updatedAt))
    fail("createdAt/updatedAt must be ISO-compatible dates")
  if (Date.parse(String(record.updatedAt)) < Date.parse(String(record.createdAt)))
    fail("updatedAt cannot precede createdAt")
  const checks = validateChecks(record.checks)
  validateTestSummary(record.tests)
  validateEnvironment(record.environment)
  validateEngines(record.engines)
  validatePhysicsDiagnostics(record.physics)

  const required = checks.filter((check) => check.required === true)
  if (record.status === "technically-verified") {
    const technical = required.filter((check) => check.stage !== "editorial" && check.stage !== "publication")
    if (technical.length === 0 || technical.some((check) => check.outcome !== "passed"))
      fail("technically-verified requires every required technical check to pass")
  }
  if (record.status === "verified" || record.status === "published") {
    if (required.length === 0 || required.some((check) => check.outcome !== "passed"))
      fail("verified/published requires at least one required check and all required checks passing")
    const tests = record.tests as Record<string, unknown>
    if (Number(tests.total) === 0 || Number(tests.failed) > 0)
      fail("verified/published requires a non-empty test run with zero failed tests")
  }
  if (
    record.status === "published" &&
    !required.some((check) => check.stage === "publication" && check.outcome === "passed")
  )
    fail("published status requires a required publication check to pass")
  const failedTests = record.tests as Record<string, unknown>
  if (
    record.status === "failed" &&
    !checks.some((check) => check.outcome === "failed") &&
    Number(failedTests.failed) === 0
  )
    fail("failed status requires a failed check or failed test")
  if (record.physics && (!Array.isArray(record.engines) || record.engines.length === 0))
    fail("physics diagnostics require at least one engine build identity")
}
