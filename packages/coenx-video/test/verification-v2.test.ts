import { describe, expect, it } from "bun:test"
import type { PrivateVerificationRecordV2 } from "../src/model/verification-v2"
import { validatePrivateVerificationRecordV2 } from "../src/model/validate-private-verification-v2"
import { validateSceneGraphV2 } from "../src/model/scene-graph-v2"
import type { VideoCompositionV2 } from "../src/model/types-v2"

const HASH = "a".repeat(64)

function record(status: PrivateVerificationRecordV2["status"] = "verified"): PrivateVerificationRecordV2 {
  return {
    schemaVersion: 1,
    visibility: "private",
    recordId: "verification-run-01",
    artifactSha256: HASH,
    compositionSha256: "b".repeat(64),
    compositionSchemaVersion: 2,
    status,
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:01:00.000Z",
    checks: [
      {
        id: "schema-validation",
        stage: "structural",
        required: true,
        outcome: "passed",
        traceRef: "trace-run-0001",
      },
    ],
    tests: { total: 4, passed: 4, failed: 0, skipped: 0, durationMs: 125 },
    environment: {
      os: "linux",
      architecture: "x64",
      runtime: "bun",
      runtimeVersion: "1.4.5",
    },
    engines: [
      {
        adapterId: "box2d3-wasm",
        engineVersion: "3.3.0",
        buildFlavor: "compat",
        runtime: "bun-wasm",
        binarySha256: HASH,
      },
    ],
    physics: {
      stepCount: 120,
      bodyCount: 10,
      colliderCount: 12,
      jointCount: 2,
      contactCount: 8,
      solverTimeMs: 1.25,
      droppedSteps: 0,
      overBudget: false,
      replaySha256: HASH,
    },
  }
}

describe("private verification records v2", () => {
  it("validates a private artifact-bound verification record", () => {
    expect(() => validatePrivateVerificationRecordV2(record())).not.toThrow()
  })

  it("rejects verified status when a required gate is pending or skipped", () => {
    const pending = record()
    pending.checks[0]!.outcome = "pending"
    delete pending.checks[0]!.traceRef
    expect(() => validatePrivateVerificationRecordV2(pending)).toThrow(/all required checks passing/)

    const skipped = record()
    skipped.checks[0]!.outcome = "skipped"
    skipped.checks[0]!.reason = "Browser runner was unavailable"
    delete skipped.checks[0]!.traceRef
    expect(() => validatePrivateVerificationRecordV2(skipped)).toThrow(/all required checks passing/)
  })

  it("rejects non-private, unhashed and path-like evidence references", () => {
    const publicRecord = { ...record(), visibility: "public" } as unknown as PrivateVerificationRecordV2
    expect(() => validatePrivateVerificationRecordV2(publicRecord)).toThrow(/visibility must be private/)

    const missingHash = record()
    missingHash.artifactSha256 = "not-a-hash"
    expect(() => validatePrivateVerificationRecordV2(missingHash)).toThrow(/SHA-256 hashes are required/)

    const pathReference = record()
    pathReference.checks[0]!.traceRef = "/home/user/private-trace"
    expect(() => validatePrivateVerificationRecordV2(pathReference)).toThrow(/opaque reference/)
  })

  it("accepts ISO timestamps with explicit offsets and rejects impossible calendar dates", () => {
    const offset = record()
    offset.createdAt = "2026-12-15T01:00:00+01:00"
    offset.updatedAt = "2026-12-15T01:01:00+01:00"
    expect(() => validatePrivateVerificationRecordV2(offset)).not.toThrow()

    const impossible = record()
    impossible.createdAt = "2026-02-30T00:00:00.000Z"
    expect(() => validatePrivateVerificationRecordV2(impossible)).toThrow(/createdAt\/updatedAt/)
  })

  it("requires a publication gate for published status and a passing test run for verified status", () => {
    const published = record("published")
    published.checks.push({
      id: "publication",
      stage: "publication",
      required: true,
      outcome: "passed",
      traceRef: "publication-run-0001",
    })
    expect(() => validatePrivateVerificationRecordV2(published)).not.toThrow()

    const missingGate = record("published")
    expect(() => validatePrivateVerificationRecordV2(missingGate)).toThrow(/publication check to pass/)

    const failedTests = record("verified")
    failedTests.tests.failed = 1
    failedTests.tests.passed = 3
    expect(() => validatePrivateVerificationRecordV2(failedTests)).toThrow(/zero failed tests/)
  })

  it("rejects private verification metadata nested inside scenes and visual nodes", () => {
    const nestedScene = {
      version: 2,
      id: "nested-private-scene",
      title: "Nested private metadata",
      stage: { width: 10, height: 10, fps: 30 },
      scenes: [{ id: "main", durationFrames: 1, nodes: [], verificationMetadata: record() }],
      prefabs: [],
    } as unknown as VideoCompositionV2
    expect(() => validateSceneGraphV2(nestedScene)).toThrow(/private verification metadata must live/)

    const nestedNode = {
      version: 2,
      id: "nested-private-node",
      title: "Nested private metadata",
      stage: { width: 10, height: 10, fps: 30 },
      scenes: [
        {
          id: "main",
          durationFrames: 1,
          nodes: [
            {
              id: "shape",
              kind: "rect",
              x: 0,
              y: 0,
              width: 1,
              height: 1,
              fill: "#fff",
              privateVerificationRecord: record(),
            },
          ],
        },
      ],
      prefabs: [],
    } as unknown as VideoCompositionV2
    expect(() => validateSceneGraphV2(nestedNode)).toThrow(/private verification metadata must live/)
  })

  it("rejects embedding private verification records in public composition JSON", () => {
    const composition = {
      version: 2,
      id: "public-project",
      title: "Public composition",
      stage: { width: 10, height: 10, fps: 30 },
      scenes: [{ id: "main", durationFrames: 1, nodes: [] }],
      prefabs: [],
      verification: record(),
    } as unknown as VideoCompositionV2
    expect(() => validateSceneGraphV2(composition)).toThrow(/private verification metadata must live/)
  })
})
