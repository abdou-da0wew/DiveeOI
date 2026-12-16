import type { PhysicsBody, PhysicsBody3D, VideoComposition } from "./types"
import type { VideoCompositionV2 } from "./types-v2"
import { validateComposition } from "./validate"
import { validateCompositionV2 } from "./validate-composition-v2"

export type SerializedVideoComposition = VideoComposition | VideoCompositionV2

export type CompositionMigrationErrorCode =
  | "missing-version"
  | "invalid-version"
  | "unsupported-version"
  | "invalid-v1"
  | "invalid-v2"
  | "migration-failed"

export class CompositionMigrationError extends Error {
  constructor(
    readonly code: CompositionMigrationErrorCode,
    readonly suppliedVersion: unknown,
    message: string,
    readonly issues: string[] = [],
  ) {
    super(message)
    this.name = "CompositionMigrationError"
  }
}

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function assertV1Structure(value: unknown): asserts value is VideoComposition {
  if (!isRecord(value)) throw new Error("composition must be an object")
  if (typeof value.id !== "string" || typeof value.title !== "string")
    throw new Error("composition id and title must be strings")
  if (!isRecord(value.stage)) throw new Error("composition stage must be an object")
  if (!Array.isArray(value.scenes)) throw new Error("composition scenes must be an array")
  for (const [index, scene] of value.scenes.entries()) {
    if (!isRecord(scene) || typeof scene.id !== "string" || !Array.isArray(scene.nodes))
      throw new Error(`scene[${index}] must contain an id and nodes array`)
    if (!Number.isInteger(scene.durationFrames)) throw new Error(`scene[${index}] durationFrames must be an integer`)
    for (const [nodeIndex, node] of scene.nodes.entries()) {
      if (!isRecord(node) || typeof node.id !== "string" || typeof node.kind !== "string")
        throw new Error(`scene[${index}].nodes[${nodeIndex}] must be a typed node object`)
    }
    for (const key of ["pathDefinitions", "clipPaths", "masks", "paints", "interactions", "lights3d"] as const) {
      if (scene[key] !== undefined && !Array.isArray(scene[key]))
        throw new Error(`scene[${index}].${key} must be an array`)
    }
    if (scene.physics !== undefined && (!isRecord(scene.physics) || !Array.isArray(scene.physics.bodies)))
      throw new Error(`scene[${index}].physics.bodies must be an array`)
    if (scene.physics3d !== undefined && (!isRecord(scene.physics3d) || !Array.isArray(scene.physics3d.bodies)))
      throw new Error(`scene[${index}].physics3d.bodies must be an array`)
  }
  for (const key of ["audio", "timeline", "fonts"] as const) {
    if (value[key] !== undefined && !Array.isArray(value[key])) throw new Error(`composition ${key} must be an array`)
  }
  if (value.assets !== undefined && !isRecord(value.assets)) throw new Error("composition assets must be an object")
  if (value.initialState !== undefined && !isRecord(value.initialState))
    throw new Error("composition initialState must be an object")
}

const STAGE_UNITS_PER_METER = 100
const FIXED_TIME_STEP_SECONDS = 1 / 60

function stageVectorToMeters(vector: readonly [number, number]): [number, number] {
  return [vector[0] / STAGE_UNITS_PER_METER, -vector[1] / STAGE_UNITS_PER_METER]
}

function convertPhysics2D(body: PhysicsBody, index: number, sceneId: string) {
  const isStatic = body.isStatic === true || body.mass <= 0
  const width = body.size[0]
  const height = body.size[1]
  const collider = body.collider ?? "aabb"
  const shape =
    collider === "circle"
      ? {
          id: `collider-${index + 1}`,
          shape: "circle" as const,
          radius: Math.min(width, height) / (2 * STAGE_UNITS_PER_METER),
          ...(body.restitution === undefined ? {} : { restitution: body.restitution }),
        }
      : {
          id: `collider-${index + 1}`,
          shape: "box" as const,
          halfExtents: [width / (2 * STAGE_UNITS_PER_METER), height / (2 * STAGE_UNITS_PER_METER)] as [number, number],
          ...(body.restitution === undefined ? {} : { restitution: body.restitution }),
        }

  return {
    id: `body-${index + 1}`,
    node: { sceneId, path: [body.nodeId] },
    mode: isStatic ? ("static" as const) : ("dynamic" as const),
    ...(body.position ? { position: stageVectorToMeters(body.position) } : {}),
    rotation: 0,
    angularVelocity: 0,
    gravityScale: 1,
    fixedRotation: true,
    bullet: false,
    allowSleep: false,
    ...(!isStatic && body.mass > 0 ? { mass: body.mass } : {}),
    linearVelocity: stageVectorToMeters(body.velocity),
    colliders: [shape],
  }
}

function convertPhysics3D(body: PhysicsBody3D, index: number, sceneId: string) {
  const isStatic = body.isStatic === true || body.mass <= 0
  const [width, height, depth] = body.size
  const collider = body.collider ?? "aabb"
  const shape =
    collider === "sphere"
      ? {
          id: `collider-${index + 1}`,
          shape: "sphere" as const,
          radius: Math.min(width, height, depth) / 2,
          ...(body.friction === undefined ? {} : { friction: body.friction }),
          ...(body.restitution === undefined ? {} : { restitution: body.restitution }),
        }
      : {
          id: `collider-${index + 1}`,
          shape: "cuboid" as const,
          halfExtents: [width / 2, height / 2, depth / 2] as [number, number, number],
          ...(body.friction === undefined ? {} : { friction: body.friction }),
          ...(body.restitution === undefined ? {} : { restitution: body.restitution }),
        }

  return {
    id: `body-${index + 1}`,
    node: { sceneId, path: [body.nodeId] },
    mode: isStatic ? ("static" as const) : ("dynamic" as const),
    ...(body.position ? { position: body.position } : {}),
    rotation: body.rotation ?? [0, 0, 0],
    linearVelocity: body.velocity,
    ...(body.angularVelocity ? { angularVelocity: body.angularVelocity } : {}),
    gravityScale: 1,
    ccd: false,
    allowSleep: false,
    ...(!isStatic && body.mass > 0 ? { mass: body.mass } : {}),
    colliders: [shape],
  }
}

/** Explicit, loss-preserving mapping from the legacy 2D stage-coordinate system to SI. */
function migrateScenePhysics(scene: VideoComposition["scenes"][number]) {
  const physics = scene.physics
  const physics3d = scene.physics3d
  return {
    ...(physics
      ? {
          physics: {
            stageUnitsPerMeter: STAGE_UNITS_PER_METER,
            // The v1 fallback runtime defaults to [0, 980] stage units/s².
            gravity: stageVectorToMeters(physics.gravity ?? [0, 980]),
            fixedTimeStepSeconds: FIXED_TIME_STEP_SECONDS,
            allowSleep: false,
            continuousCollision: false,
            bodies: physics.bodies.map((body, index) => convertPhysics2D(body, index, scene.id)),
            joints: [],
          },
        }
      : {}),
    ...(physics3d
      ? {
          physics3d: {
            worldUnitsPerMeter: 1,
            ...(physics3d.gravity ? { gravity: physics3d.gravity } : {}),
            fixedTimeStepSeconds: FIXED_TIME_STEP_SECONDS,
            ...(physics3d.substeps === undefined ? {} : { substeps: physics3d.substeps }),
            ...(physics3d.bounds ? { bounds: physics3d.bounds } : {}),
            bodies: physics3d.bodies.map((body, index) => convertPhysics3D(body, index, scene.id)),
            joints: [],
          },
        }
      : {}),
  }
}

function migrateV1ToV2(input: VideoComposition): VideoCompositionV2 {
  const clone = structuredClone(input)
  return {
    ...clone,
    version: 2,
    prefabs: [],
    scenes: clone.scenes.map((scene) => {
      const sceneWithoutLegacyPhysics = Object.fromEntries(
        Object.entries(scene).filter(([key]) => key !== "physics" && key !== "physics3d"),
      ) as Omit<typeof scene, "physics" | "physics3d">
      return {
        ...sceneWithoutLegacyPhysics,
        ...migrateScenePhysics(scene),
      }
    }),
  }
}

/**
 * Normalize an untrusted serialized composition to the current schema.
 * The v1 migration is pure, deterministic, and filesystem-independent.
 */
export function migrateCompositionToLatest(input: unknown): VideoCompositionV2 {
  if (!isRecord(input) || !Object.hasOwn(input, "version")) {
    throw new CompositionMigrationError(
      "missing-version",
      undefined,
      "composition is missing its numeric version discriminator",
    )
  }

  const version = input.version
  if (typeof version !== "number" || !Number.isInteger(version)) {
    throw new CompositionMigrationError("invalid-version", version, "composition version must be an integer number")
  }

  if (version === 2) {
    try {
      const normalized = structuredClone(input) as unknown as VideoCompositionV2
      validateCompositionV2(normalized)
      return normalized
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown v2 validation failure"
      throw new CompositionMigrationError("invalid-v2", version, "composition v2 is invalid: " + message, [message])
    }
  }

  if (version !== 1) {
    throw new CompositionMigrationError(
      "unsupported-version",
      version,
      `unsupported composition version ${version}; supported versions: 1, 2`,
    )
  }

  try {
    assertV1Structure(input)
    validateComposition(input)
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown v1 validation failure"
    throw new CompositionMigrationError("invalid-v1", version, "composition v1 is invalid: " + message, [message])
  }

  try {
    const migrated = migrateV1ToV2(input)
    validateCompositionV2(migrated)
    return migrated
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown v1-to-v2 migration failure"
    throw new CompositionMigrationError("migration-failed", version, "composition v1 could not be migrated safely", [
      message,
    ])
  }
}
