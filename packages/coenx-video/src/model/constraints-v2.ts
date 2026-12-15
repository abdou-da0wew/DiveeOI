import type { Vec2 } from "./types"
import type { NodeAddressV2 } from "./types-v2"

/** A constraint target uses logical stage coordinates, not physics metres. */
export type ConstraintTargetV2 = { kind: "node"; address: NodeAddressV2 } | { kind: "world"; position: Vec2 }

export interface ConstraintBaseV2 {
  id: string
  enabled?: boolean
  priority?: number
}

/** Parent/child attachment; offsets use stage units and rotationOffset uses degrees. */
export interface AttachConstraintV2 extends ConstraintBaseV2 {
  kind: "attach"
  node: NodeAddressV2
  target: ConstraintTargetV2
  offset?: Vec2
  rotationOffset?: number
}

/** Align one entity edge/center with another entity's corresponding axis. */
export interface AlignConstraintV2 extends ConstraintBaseV2 {
  kind: "align"
  node: NodeAddressV2
  target: ConstraintTargetV2
  axis: "x" | "y"
  alignment: "start" | "center" | "end"
  offset?: number
}

/** Follow a target with stage-unit offset and optional normalized response factor. */
export interface FollowConstraintV2 extends ConstraintBaseV2 {
  kind: "follow"
  node: NodeAddressV2
  target: ConstraintTargetV2
  offset?: Vec2
  smoothing?: number
}

/** Pin an entity anchor to a fixed world coordinate. */
export interface PinConstraintV2 extends ConstraintBaseV2 {
  kind: "pin"
  node: NodeAddressV2
  anchor: Vec2
  localAnchor?: Vec2
}

/** Point an entity's local forward axis toward another entity/world point; angleOffset is degrees. */
export interface LookAtConstraintV2 extends ConstraintBaseV2 {
  kind: "look-at"
  node: NodeAddressV2
  target: ConstraintTargetV2
  angleOffset?: number
}

/** Maintain a stage-unit exact, minimum or maximum center-to-center distance. */
export interface DistanceConstraintV2 extends ConstraintBaseV2 {
  kind: "distance"
  node: NodeAddressV2
  target: ConstraintTargetV2
  distance: number
  mode: "exact" | "minimum" | "maximum"
}

/** A damped stage-space spring; frequency is Hz and dampingRatio is dimensionless. */
export interface SpringConstraintV2 extends ConstraintBaseV2 {
  kind: "spring"
  node: NodeAddressV2
  target: ConstraintTargetV2
  restLength: number
  frequencyHz: number
  dampingRatio: number
}

/** Move an entity along a path resource using an authored normalized progress. */
export interface PathFollowConstraintV2 extends ConstraintBaseV2 {
  kind: "path-follow"
  node: NodeAddressV2
  pathId: string
  progress: number
  orientation: "fixed" | "tangent"
  offset?: Vec2
}

/** Apply a deterministic row/column/grid layout; gap and padding use stage units. */
export interface LayoutConstraintV2 extends ConstraintBaseV2 {
  kind: "layout"
  group: NodeAddressV2
  mode: "row" | "column" | "grid"
  gap?: number
  padding?: number
  columns?: number
  alignment?: "start" | "center" | "end" | "stretch"
}

export type SceneConstraintV2 =
  | AttachConstraintV2
  | AlignConstraintV2
  | FollowConstraintV2
  | PinConstraintV2
  | LookAtConstraintV2
  | DistanceConstraintV2
  | SpringConstraintV2
  | PathFollowConstraintV2
  | LayoutConstraintV2
