import { createHash } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { readZip } from "../../../coenx-video/src/container/zip"


export const COENX_REQUIRED_VERIFICATION_GATES = [
  "artifactHash",
  "sourceHash",
  "containerStructure",
  "engineVersions",
  "capabilities",
  "testEvidence",
  "runtimePlayback",
  "appPreview",
] as const

export type CoenxVerificationGate = (typeof COENX_REQUIRED_VERIFICATION_GATES)[number]

/** A preview stays VERIFYING until every required independent gate is explicit true. */
export function resolveCoenxVerificationState(gates: Partial<Record<CoenxVerificationGate, boolean>>) {
  const missing = COENX_REQUIRED_VERIFICATION_GATES.filter((gate) => gates[gate] !== true)
  return { status: missing.length === 0 ? "VERIFIED-OK" as const : "VERIFYING" as const, missing }
}

export type CoenxContainerValidationDecision =
  | { ok: true; validated: unknown; artifactSha256?: string; sourceSha256?: string }
  | { ok: false; error: string }

function sha256(value: Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}

/**
 * Convert the container validator's structured result into a fail-closed
 * verification decision. A returned object is not itself proof of validity:
 * only an explicit ok:true can pass this gate.
 */
export function normalizeCoenxContainerValidation(value: unknown): CoenxContainerValidationDecision {
  if (typeof value !== "object" || value === null || !("ok" in value)) {
    return { ok: false, error: "container validator returned an invalid result" }
  }

  const result = value as { ok?: unknown; issues?: unknown }
  if (result.ok !== true) {
    const issues = Array.isArray(result.issues)
      ? result.issues.filter((issue): issue is string => typeof issue === "string")
      : []

    return {
      ok: false,
      error:
        issues.length > 0
          ? issues.join("; ").slice(0, 900)
          : "container validation did not explicitly confirm validity",
    }
  }

  return { ok: true, validated: value }
}

/**
 * Validate an immutable byte-for-byte snapshot of the requested artifact.
 * The returned hashes bind the verdict to both the exact archive and its
 * embedded composition source, rather than to a mutable path or draft state.
 */
export async function validateCoenxContainerForVerification(
  filePath: string,
): Promise<CoenxContainerValidationDecision> {
  let temporaryRoot: string | undefined
  try {
    const bytes = await readFile(filePath)
    const artifactSha256 = sha256(bytes)
    const entries = readZip(bytes)
    const composition = entries.get("composition.json")
    if (!composition) return { ok: false, error: "container is missing composition.json" }

    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "coenx-verify-snapshot-"))
    const snapshotPath = path.join(temporaryRoot, "artifact.coenx4")
    await writeFile(snapshotPath, bytes, { flag: "wx" })

    const container = await import("@diveeoi/coenx-video/container")
    const result = await container.validateCoenx(snapshotPath)
    const decision = normalizeCoenxContainerValidation(result)
    if (!decision.ok) {
      return {
        ok: false,
        error: decision.error.replaceAll(snapshotPath, "<artifact>"),
      }
    }

    return {
      ok: true,
      validated: decision.validated,
      artifactSha256,
      sourceSha256: sha256(composition),
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, error: message.replaceAll(filePath, "<artifact>").slice(0, 900) }
  } finally {
    if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true }).catch(() => {})
  }
}
