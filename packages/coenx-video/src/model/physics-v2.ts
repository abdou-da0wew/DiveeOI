import type { Vec2 } from "./types"
import type { NodeAddressV2 } from "./types-v2"

export type PhysicsBodyModeV2 = "dynamic" | "static" | "kinematic"

export interface CollisionFilterV2 {
  /** 16-bit category membership mask. */
  categoryBits?: number
  /** 16-bit collision acceptance mask. */
  maskBits?: number
  /** Signed 16-bit override group; same non-zero group forces allow/deny. */
  groupIndex?: number
}

export interface ColliderMaterialV2 {
  friction?: number
  restitution?: number
  restitutionThreshold?: number
  sensor?: boolean
  filter?: CollisionFilterV2
}

export interface ColliderMaterial2DV2 extends ColliderMaterialV2 {
  /** Surface density in kg/m²; body mass overrides density-derived mass. */
  density?: number
}

export interface Collider2DBaseV2 extends ColliderMaterial2DV2 {
  id: string
  localPosition?: Vec2
  localRotation?: number
}

export interface CircleCollider2DV2 extends Collider2DBaseV2 {
  shape: "circle"
  /** Radius in metres. */
  radius: number
}

export interface BoxCollider2DV2 extends Collider2DBaseV2 {
  shape: "box"
  /** Local half-width/half-height in metres. */
  halfExtents: Vec2
}

export interface CapsuleCollider2DV2 extends Collider2DBaseV2 {
  shape: "capsule"
  pointA: Vec2
  pointB: Vec2
  /** Capsule radius in metres. */
  radius: number
}

export interface PolygonCollider2DV2 extends Collider2DBaseV2 {
  shape: "polygon"
  /** Convex local-space vertices in metres; Box2D 3.3 supports at most 8. */
  vertices: Vec2[]
}

export interface SegmentCollider2DV2 extends Collider2DBaseV2 {
  shape: "segment"
  pointA: Vec2
  pointB: Vec2
}

export interface ChainCollider2DV2 extends Collider2DBaseV2 {
  shape: "chain"
  points: Vec2[]
  loop?: boolean
}

export type Collider2DV2 =
  | CircleCollider2DV2
  | BoxCollider2DV2
  | CapsuleCollider2DV2
  | PolygonCollider2DV2
  | SegmentCollider2DV2
  | ChainCollider2DV2

export interface RigidBody2DV2 {
  id: string
  node: NodeAddressV2
  mode: PhysicsBodyModeV2
  /** Initial world position in metres. */
  position?: Vec2
  /** Initial body angle in radians; defaults to 0. */
  rotation?: number
  /** Linear velocity in metres/second; defaults to [0, 0]. */
  linearVelocity?: Vec2
  /** Angular velocity in radians/second. */
  angularVelocity?: number
  /** Optional total mass override; otherwise collider density determines mass. */
  mass?: number
  linearDamping?: number
  angularDamping?: number
  /** Multiplier for world gravity; defaults to 1. */
  gravityScale?: number
  /** Rotation is enabled by default; true locks angular motion. */
  fixedRotation?: boolean
  /** Continuous collision is disabled by default. */
  bullet?: boolean
  /** Dynamic bodies may sleep by default; set false for deterministic always-awake behavior. */
  allowSleep?: boolean
  colliders: Collider2DV2[]
}

export interface JointBase2DV2 {
  id: string
  bodyA: string
  bodyB: string
  /** Local/world joint anchor positions in metres, depending on the selected anchor space contract. */
  anchorA?: Vec2
  anchorB?: Vec2
  collideConnected?: boolean
}

export interface DistanceJoint2DV2 extends JointBase2DV2 {
  type: "distance"
  /** Distances are metres; spring frequency is Hz and dampingRatio is dimensionless. */
  restLength: number
  minLength?: number
  maxLength?: number
  frequencyHz?: number
  dampingRatio?: number
}

export interface RevoluteJoint2DV2 extends JointBase2DV2 {
  /** Angles are radians; motor speed is radians/second and maxTorque is N·m. */
  type: "revolute"
  referenceAngle?: number
  limits?: { lower: number; upper: number }
  motor?: { speed: number; maxTorque: number }
}

export interface PrismaticJoint2DV2 extends JointBase2DV2 {
  /** Translation limits are metres; motor speed is metres/second and maxForce is newtons. */
  type: "prismatic"
  axis: Vec2
  referenceAngle?: number
  limits?: { lower: number; upper: number }
  motor?: { speed: number; maxForce: number }
}

export interface WeldJoint2DV2 extends JointBase2DV2 {
  type: "weld"
  referenceAngle?: number
  frequencyHz?: number
  dampingRatio?: number
}

export interface WheelJoint2DV2 extends JointBase2DV2 {
  type: "wheel"
  axis: Vec2
  frequencyHz?: number
  dampingRatio?: number
  motor?: { speed: number; maxTorque: number }
}

export interface MotorJoint2DV2 extends JointBase2DV2 {
  type: "motor"
  linearOffset?: Vec2
  angularOffset?: number
  maxForce: number
  maxTorque: number
  correctionFactor?: number
}

export type Joint2DV2 =
  | DistanceJoint2DV2
  | RevoluteJoint2DV2
  | PrismaticJoint2DV2
  | WeldJoint2DV2
  | WheelJoint2DV2
  | MotorJoint2DV2

export interface PhysicsWorld2DV2 {
  /** Logical stage units per physical metre; default contract value is 100. */
  stageUnitsPerMeter: number
  /** World-space gravity in metres/second², with +Y up; default is [0, -9.81]. */
  gravity?: Vec2
  /** Canonical v2 simulation step: exactly 1/60 second. */
  fixedTimeStepSeconds: number
  velocityIterations?: number
  positionIterations?: number
  substeps?: number
  /** Dynamic bodies may sleep by default. */
  allowSleep?: boolean
  /** Defaults to false. */
  continuousCollision?: boolean
  bodies: RigidBody2DV2[]
  joints: Joint2DV2[]
}
