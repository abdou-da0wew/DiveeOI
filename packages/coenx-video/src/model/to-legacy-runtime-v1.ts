import type { PhysicsBody, PhysicsBody3D, PhysicsSettings, Physics3DSettings, VideoComposition } from "./types"
import type { Collider2DV2, Collider3DV2, PhysicsWorld2DV2, PhysicsWorld3DV2 } from "./types-v2"
import type { VideoCompositionV2 } from "./types-v2"

function scaled(value: number, factor: number) {
  return Math.round(value * factor * 1_000_000_000) / 1_000_000_000
}

export class UnsupportedV2RuntimeFeatureError extends Error {
  constructor(
    readonly feature: string,
    readonly phase: string,
  ) {
    super(`Current Coenx runtime cannot execute v2 ${feature}; support is scheduled for ${phase}.`)
    this.name = "UnsupportedV2RuntimeFeatureError"
  }
}

function requireLegacyAddress(address: { sceneId: string; path: string[] }, sceneId: string, owner: string) {
  if (address.sceneId !== sceneId || address.path.length !== 1) {
    throw new UnsupportedV2RuntimeFeatureError(`${owner} nested node addresses`, "Phase 4/5 runtime integration")
  }
  return address.path[0]!
}

function assertNoUnsupportedMaterial(collider: Collider2DV2 | Collider3DV2, owner: string, allowFriction: boolean) {
  if (
    collider.density !== undefined ||
    (!allowFriction && collider.friction !== undefined) ||
    collider.restitutionThreshold !== undefined ||
    collider.sensor !== undefined ||
    collider.filter !== undefined ||
    collider.localPosition !== undefined ||
    collider.localRotation !== undefined
  ) {
    throw new UnsupportedV2RuntimeFeatureError(`${owner} collider material/local transforms`, "Phase 5")
  }
}

function legacyPhysics2D(world: PhysicsWorld2DV2, sceneId: string): PhysicsSettings {
  if (world.joints.length) throw new UnsupportedV2RuntimeFeatureError("2D joints", "Phase 5")
  if (world.fixedTimeStepSeconds !== 1 / 60) {
    throw new UnsupportedV2RuntimeFeatureError("custom 2D fixed timestep", "Phase 5")
  }
  if (
    world.velocityIterations !== undefined ||
    world.positionIterations !== undefined ||
    world.substeps !== undefined
  ) {
    throw new UnsupportedV2RuntimeFeatureError("2D solver settings", "Phase 5")
  }
  if (world.bodies.some((body) => body.mode === "dynamic") && world.allowSleep !== false) {
    throw new UnsupportedV2RuntimeFeatureError("2D body sleeping", "Phase 5")
  }
  if (world.continuousCollision === true) {
    throw new UnsupportedV2RuntimeFeatureError("2D continuous collision", "Phase 5")
  }
  const scale = world.stageUnitsPerMeter
  const gravity = world.gravity ?? [0, -9.81]
  return {
    gravity: [scaled(gravity[0], scale), scaled(-gravity[1], scale)] as [number, number],
    bodies: world.bodies.map((body): PhysicsBody => {
      const nodeId = requireLegacyAddress(body.node, sceneId, "2D body")
      if (body.mode === "kinematic") throw new UnsupportedV2RuntimeFeatureError("kinematic 2D bodies", "Phase 5")
      if (body.colliders.length !== 1)
        throw new UnsupportedV2RuntimeFeatureError("multiple 2D colliders per body", "Phase 5")
      const collider = body.colliders[0]!
      assertNoUnsupportedMaterial(collider, "2D", false)
      if (
        (body.rotation !== undefined && body.rotation !== 0) ||
        (body.angularVelocity !== undefined && body.angularVelocity !== 0) ||
        (body.linearDamping !== undefined && body.linearDamping !== 0) ||
        (body.angularDamping !== undefined && body.angularDamping !== 0) ||
        (body.gravityScale !== undefined && body.gravityScale !== 1) ||
        body.fixedRotation === false ||
        body.bullet === true ||
        (body.mode === "dynamic" && body.allowSleep !== false) ||
        (body.mode === "dynamic" && body.colliders.some((item) => item.shape === "box") && body.fixedRotation !== true)
      ) {
        throw new UnsupportedV2RuntimeFeatureError("advanced 2D body properties", "Phase 5")
      }
      let size: [number, number]
      let colliderKind: PhysicsBody["collider"]
      if (collider.shape === "circle") {
        size = [collider.radius * 2 * scale, collider.radius * 2 * scale]
        colliderKind = "circle"
      } else if (collider.shape === "box") {
        size = [collider.halfExtents[0] * 2 * scale, collider.halfExtents[1] * 2 * scale]
        colliderKind = "aabb"
      } else {
        throw new UnsupportedV2RuntimeFeatureError(`${collider.shape} 2D colliders`, "Phase 5")
      }
      return {
        nodeId,
        ...(body.position
          ? { position: [scaled(body.position[0], scale), scaled(-body.position[1], scale)] as [number, number] }
          : {}),
        mass: body.mass ?? 0,
        velocity: body.linearVelocity
          ? [scaled(body.linearVelocity[0], scale), scaled(-body.linearVelocity[1], scale)]
          : [0, 0],
        size,
        collider: colliderKind,
        ...(collider.restitution === undefined ? {} : { restitution: collider.restitution }),
        isStatic: body.mode === "static",
      }
    }),
  }
}

function legacyPhysics3D(world: PhysicsWorld3DV2, sceneId: string): Physics3DSettings {
  if (world.joints.length) throw new UnsupportedV2RuntimeFeatureError("3D joints", "Phase 8")
  if (world.fixedTimeStepSeconds !== 1 / 60) {
    throw new UnsupportedV2RuntimeFeatureError("custom 3D fixed timestep", "Phase 8")
  }
  const scale = world.worldUnitsPerMeter
  const gravity = world.gravity ?? [0, -9.81, 0]
  return {
    gravity: gravity.map((value) => scaled(value, scale)) as [number, number, number],
    ...(world.bounds
      ? {
          bounds: {
            min: world.bounds.min.map((value) => value * scale) as [number, number, number],
            max: world.bounds.max.map((value) => value * scale) as [number, number, number],
          },
        }
      : {}),
    ...(world.substeps === undefined ? {} : { substeps: world.substeps }),
    bodies: world.bodies.map((body): PhysicsBody3D => {
      const nodeId = requireLegacyAddress(body.node, sceneId, "3D body")
      if (body.mode === "kinematic") throw new UnsupportedV2RuntimeFeatureError("kinematic 3D bodies", "Phase 8")
      if (body.colliders.length !== 1)
        throw new UnsupportedV2RuntimeFeatureError("multiple 3D colliders per body", "Phase 8")
      const collider = body.colliders[0]!
      assertNoUnsupportedMaterial(collider, "3D", true)
      if (
        (body.linearDamping !== undefined && body.linearDamping !== 0) ||
        (body.angularDamping !== undefined && body.angularDamping !== 0) ||
        (body.gravityScale !== undefined && body.gravityScale !== 1) ||
        body.ccd === true ||
        (body.mode === "dynamic" && body.allowSleep !== false)
      ) {
        throw new UnsupportedV2RuntimeFeatureError("advanced 3D body properties", "Phase 8")
      }
      let size: [number, number, number]
      let colliderKind: PhysicsBody3D["collider"]
      if (collider.shape === "sphere") {
        size = [collider.radius * 2, collider.radius * 2, collider.radius * 2]
        colliderKind = "sphere"
      } else if (collider.shape === "cuboid") {
        size = [collider.halfExtents[0] * 2, collider.halfExtents[1] * 2, collider.halfExtents[2] * 2]
        colliderKind = "aabb"
      } else {
        throw new UnsupportedV2RuntimeFeatureError(`${collider.shape} 3D colliders`, "Phase 8")
      }
      return {
        nodeId,
        ...(body.position
          ? { position: body.position.map((value) => scaled(value, scale)) as [number, number, number] }
          : {}),
        velocity: body.linearVelocity
          ? (body.linearVelocity.map((value) => scaled(value, scale)) as [number, number, number])
          : [0, 0, 0],
        rotation: body.rotation,
        angularVelocity: body.angularVelocity,
        mass: body.mass ?? 0,
        size: size.map((value) => scaled(value, scale)) as [number, number, number],
        collider: colliderKind,
        ...(collider.restitution === undefined ? {} : { restitution: collider.restitution }),
        ...(collider.friction === undefined ? {} : { friction: collider.friction }),
        isStatic: body.mode === "static",
      }
    }),
  }
}

/**
 * Projects the schema-v2 document to the currently available flat runtime model.
 * It refuses to drop groups, prefabs, constraints or physics features that have
 * no equivalent in the current renderer/solver.
 */
export function toLegacyRuntimeComposition(composition: VideoCompositionV2): VideoComposition {
  if (composition.prefabs.length) {
    throw new UnsupportedV2RuntimeFeatureError("prefabs", "Phase 4 scene renderer integration")
  }
  const scenes = composition.scenes.map((scene) => {
    if (scene.constraints?.length)
      throw new UnsupportedV2RuntimeFeatureError("constraints", "Phase 5 solver integration")
    if (scene.nodes.some((node) => node.kind === "group" || node.kind === "prefab-instance")) {
      throw new UnsupportedV2RuntimeFeatureError("groups/prefab instances", "Phase 4 scene renderer integration")
    }
    return {
      ...scene,
      nodes: scene.nodes,
      ...(scene.physics ? { physics: legacyPhysics2D(scene.physics, scene.id) } : {}),
      ...(scene.physics3d ? { physics3d: legacyPhysics3D(scene.physics3d, scene.id) } : {}),
    }
  })
  return { ...composition, version: 1, scenes } as unknown as VideoComposition
}
