import type { Scene, VideoComposition, VisualNode, NodeEffect } from "./types"
import type { SceneConstraintV2 } from "./constraints-v2"
import type { PhysicsWorld2DV2 } from "./physics-v2"
import type { PhysicsWorld3DV2 } from "./physics3d-v2"

export type { SceneConstraintV2 } from "./constraints-v2"
export type { Collider2DV2, CollisionFilterV2, Joint2DV2, PhysicsWorld2DV2, RigidBody2DV2 } from "./physics-v2"
export type { Collider3DV2, ColliderMaterial3DV2, Joint3DV2, PhysicsWorld3DV2, RigidBody3DV2 } from "./physics3d-v2"

/** A local parent-space transform. Group scale is non-uniform and composition is affine. */
export interface GroupTransformV2 {
  x?: number
  y?: number
  rotation?: number
  scaleX?: number
  scaleY?: number
}

/** Stable scene-local address. Segments are node IDs from root to leaf. */
export interface NodeAddressV2 {
  sceneId: string
  path: string[]
}

export interface GroupNodeV2 {
  kind: "group"
  id: string
  transform?: GroupTransformV2
  opacity?: number
  visible?: boolean
  zIndex?: number
  clipPathId?: string
  maskId?: string
  effects?: NodeEffect[]
  children: SceneGraphNodeV2[]
}

export type PrefabParameterTypeV2 = "string" | "number" | "boolean"
export type PrefabParameterValueV2 = string | number | boolean

export interface PrefabParameterV2 {
  id: string
  type: PrefabParameterTypeV2
  defaultValue: PrefabParameterValueV2
}

export type PrefabBindablePropertyV2 =
  | "x"
  | "y"
  | "width"
  | "height"
  | "rotation"
  | "scaleX"
  | "scaleY"
  | "opacity"
  | "visible"
  | "fontSize"
  | "text"
  | "color"
  | "fill"
  | "stroke"
  | "radius"
  | "placeholder"
  | "disabled"

/** Parameter paths address nodes inside one prefab definition, before expansion. */
export interface PrefabParameterBindingV2 {
  parameterId: string
  targetPath: string[]
  property: PrefabBindablePropertyV2
}

export type PrefabResourcesV2 = Pick<Scene, "pathDefinitions" | "clipPaths" | "masks" | "paints">

export interface PrefabDefinitionV2 {
  id: string
  schemaVersion: 1
  resources?: PrefabResourcesV2
  nodes: SceneGraphNodeV2[]
  parameters: PrefabParameterV2[]
  bindings: PrefabParameterBindingV2[]
}

export interface PrefabInstanceNodeV2 {
  kind: "prefab-instance"
  id: string
  prefabId: string
  parameters: Record<string, PrefabParameterValueV2>
  transform?: GroupTransformV2
  opacity?: number
  visible?: boolean
  zIndex?: number
  clipPathId?: string
  maskId?: string
  effects?: NodeEffect[]
}

/** Existing v1 visual primitives retain their established node semantics in v2. */
export type SceneGraphNodeV2 = VisualNode | GroupNodeV2 | PrefabInstanceNodeV2
export interface SceneV2 extends Omit<Scene, "nodes" | "physics" | "physics3d"> {
  nodes: SceneGraphNodeV2[]
  constraints?: SceneConstraintV2[]
  physics?: PhysicsWorld2DV2
  physics3d?: PhysicsWorld3DV2
}

/** Versioned composition shape once schema v2 is finalized. */
export interface VideoCompositionV2 extends Omit<VideoComposition, "version" | "scenes"> {
  version: 2
  scenes: SceneV2[]
  prefabs: PrefabDefinitionV2[]
}

export interface ResolvedVisualV2 {
  kind: "visual"
  address: NodeAddressV2
  node: VisualNode
}

export interface ResolvedGroupV2 {
  kind: "group"
  address: NodeAddressV2
  transform?: GroupTransformV2
  opacity?: number
  visible?: boolean
  zIndex?: number
  clipPathId?: string
  maskId?: string
  effects?: NodeEffect[]
  prefabSourceId?: string
  /** Nearest prefab-local resource scope; child groups inherit it until another prefab instance overrides it. */
  resources?: PrefabResourcesV2
  children: ResolvedSceneGraphNodeV2[]
}

/** Renderer-neutral expanded tree; renderers apply inherited transforms/compositing. */
export type ResolvedSceneGraphNodeV2 = ResolvedVisualV2 | ResolvedGroupV2
