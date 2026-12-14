import type { VisualNode } from "./types"
import type { PrefabBindablePropertyV2, PrefabParameterTypeV2, SceneGraphNodeV2 } from "./types-v2"

const VISUAL_NODE_KINDS = new Set([
  "rect",
  "ellipse",
  "path",
  "line",
  "text",
  "image",
  "video",
  "button",
  "input",
  "select",
  "mesh3d",
])

export function isVisualNode(node: { kind: string }): node is VisualNode {
  return VISUAL_NODE_KINDS.has(node.kind)
}

export function parameterValueMatches(type: PrefabParameterTypeV2, value: unknown) {
  if (type === "string") return typeof value === "string"
  if (type === "number") return typeof value === "number" && Number.isFinite(value)
  return type === "boolean" && typeof value === "boolean"
}

export function propertyType(property: PrefabBindablePropertyV2): PrefabParameterTypeV2 {
  if (property === "visible" || property === "disabled") return "boolean"
  if (["text", "color", "fill", "stroke", "placeholder"].includes(property)) return "string"
  return "number"
}

export function isBindableProperty(value: unknown): value is PrefabBindablePropertyV2 {
  return [
    "x",
    "y",
    "width",
    "height",
    "rotation",
    "scaleX",
    "scaleY",
    "opacity",
    "visible",
    "fontSize",
    "text",
    "color",
    "fill",
    "stroke",
    "radius",
    "placeholder",
    "disabled",
  ].includes(String(value))
}

export function supportsProperty(node: VisualNode, property: PrefabBindablePropertyV2) {
  if (["x", "y", "width", "height", "rotation", "scaleX", "scaleY", "opacity", "visible"].includes(property))
    return true
  if (property === "fontSize") return node.kind === "text"
  if (property === "text") return node.kind === "text" || node.kind === "button"
  if (property === "color") return node.kind === "text" || node.kind === "button" || node.kind === "mesh3d"
  if (property === "fill")
    return node.kind === "rect" || node.kind === "ellipse" || node.kind === "path" || node.kind === "button"
  if (property === "stroke")
    return node.kind === "rect" || node.kind === "ellipse" || node.kind === "path" || node.kind === "line"
  if (property === "radius") return node.kind === "rect" || node.kind === "button"
  if (property === "placeholder") return node.kind === "input" || node.kind === "select"
  if (property === "disabled") return node.kind === "button"
  return false
}

export function collectPrefabReferences(nodes: SceneGraphNodeV2[], output: Set<string>) {
  if (!Array.isArray(nodes)) return
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue
    if (node.kind === "group" && Array.isArray(node.children)) collectPrefabReferences(node.children, output)
    else if (node.kind === "prefab-instance" && typeof node.prefabId === "string") output.add(node.prefabId)
  }
}

export function findPrefabTarget(nodes: SceneGraphNodeV2[], path: string[]) {
  if (!Array.isArray(path) || !path.length) return undefined
  let current = nodes
  for (let index = 0; index < path.length; index++) {
    if (!Array.isArray(current)) return undefined
    const node = current.find((entry) => entry?.id === path[index])
    if (!node) return undefined
    if (index === path.length - 1) return isVisualNode(node) ? node : undefined
    if (node.kind !== "group") return undefined
    current = node.children
  }
  return undefined
}
