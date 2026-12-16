import type { Vec3 } from "./types"
import type { NodeAddressV2 } from "./types-v2"
import type { ColliderMaterialV2, PhysicsBodyModeV2 } from "./physics-v2"

export interface ColliderMaterial3DV2 extends ColliderMaterialV2 {
  /** Volumetric density in kg/m³; body mass overrides density-derived mass. */
  density?: number
}

export interface Collider3DBaseV2 extends ColliderMaterial3DV2 {
  id: string
  localPosition?: Vec3
  localRotation?: Vec3
}

export interface SphereCollider3DV2 extends Collider3DBaseV2 {
  shape: "sphere"
  /** Radius in metres. */
  radius: number
}

export interface CuboidCollider3DV2 extends Collider3DBaseV2 {
  shape: "cuboid"
  /** Local half-extents in metres. */
  halfExtents: Vec3
}

export interface CapsuleCollider3DV2 extends Collider3DBaseV2 {
  shape: "capsule"
  radius: number
  halfHeight: number
}

export interface CylinderCollider3DV2 extends Collider3DBaseV2 {
  shape: "cylinder"
  radius: number
  halfHeight: number
}

export interface ConeCollider3DV2 extends Collider3DBaseV2 {
  shape: "cone"
  radius: number
  halfHeight: number
}

export interface ConvexHullCollider3DV2 extends Collider3DBaseV2 {
  shape: "convex-hull"
  vertices: Vec3[]
}

export type Collider3DV2 =
  | SphereCollider3DV2
  | CuboidCollider3DV2
  | CapsuleCollider3DV2
  | CylinderCollider3DV2
  | ConeCollider3DV2
  | ConvexHullCollider3DV2

export interface RigidBody3DV2 {
  id: string
  node: NodeAddressV2
  mode: PhysicsBodyModeV2
  /** Initial world position in metres. */
  position?: Vec3
  /** Initial Euler rotation in radians. */
  rotation?: Vec3
  /** Linear velocity in metres/second. */
  linearVelocity?: Vec3
  /** Angular velocity in radians/second. */
  angularVelocity?: Vec3
  mass?: number
  linearDamping?: number
  angularDamping?: number
  /** Multiplier for world gravity; defaults to 1. */
  gravityScale?: number
  /** Continuous collision detection is disabled by default. */
  ccd?: boolean
  /** Dynamic bodies may sleep by default; set false for deterministic always-awake behavior. */
  allowSleep?: boolean
  colliders: Collider3DV2[]
}

export interface JointBase3DV2 {
  id: string
  bodyA: string
  bodyB: string
  /** Local/world joint anchor positions in metres, depending on the selected anchor space contract. */
  anchorA?: Vec3
  anchorB?: Vec3
  collideConnected?: boolean
}

export interface FixedJoint3DV2 extends JointBase3DV2 {
  type: "fixed"
  frameRotationA?: Vec3
  frameRotationB?: Vec3
}

export interface SphericalJoint3DV2 extends JointBase3DV2 {
  type: "spherical"
  limits?: { coneAngle: number }
}

export interface RevoluteJoint3DV2 extends JointBase3DV2 {
  type: "revolute"
  axis: Vec3
  limits?: { lower: number; upper: number }
  motor?: { speed: number; maxTorque: number }
}

export interface PrismaticJoint3DV2 extends JointBase3DV2 {
  type: "prismatic"
  axis: Vec3
  limits?: { lower: number; upper: number }
  motor?: { speed: number; maxForce: number }
}

export interface RopeJoint3DV2 extends JointBase3DV2 {
  type: "rope"
  maxLength: number
}

export interface SpringJoint3DV2 extends JointBase3DV2 {
  type: "spring"
  restLength: number
  stiffness: number
  damping: number
}

export type Joint3DV2 =
  | FixedJoint3DV2
  | SphericalJoint3DV2
  | RevoluteJoint3DV2
  | PrismaticJoint3DV2
  | RopeJoint3DV2
  | SpringJoint3DV2

export interface PhysicsWorld3DV2 {
  /** Authored mesh/world units per physical metre; physics vectors remain SI values. */
  worldUnitsPerMeter: number
  /** World-space gravity in metres/second², +Y up; default is [0, -9.81, 0]. */
  gravity?: Vec3
  /** Designed for the 3D path; runtime rollout follows completed 2D parity. */
  fixedTimeStepSeconds: number
  substeps?: number
  bounds?: { min: Vec3; max: Vec3 }
  bodies: RigidBody3DV2[]
  joints: Joint3DV2[]
}
