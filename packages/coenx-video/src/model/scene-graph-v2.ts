import type { VisualNode } from "./types"
import { SceneGraphV2Error, validateSceneGraphV2Parts } from "./scene-graph-v2-validation"
import { isVisualNode } from "./scene-graph-v2-prefab-utils"
import type {
  GroupNodeV2,
  NodeAddressV2,
  PrefabDefinitionV2,
  PrefabInstanceNodeV2,
  PrefabParameterValueV2,
  ResolvedGroupV2,
  ResolvedSceneGraphNodeV2,
  SceneGraphNodeV2,
  SceneV2,
} from "./types-v2"

const MAX_EXPANDED_NODES = 20_000

export { SceneGraphV2Error, validateSceneGraphV2 } from "./scene-graph-v2-validation"

export function nodeAddressKey(address: NodeAddressV2) {
  if (!address.path.length || address.path.some((segment) => !/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(segment)))
    throw new Error("Node addresses need valid identifier path segments")
  return address.path.join("/")
}

function isGroup(node: SceneGraphNodeV2): node is GroupNodeV2 {
  return node.kind === "group"
}

function parameterValues(instance: PrefabInstanceNodeV2, prefab: PrefabDefinitionV2) {
  const supplied = instance.parameters
  const definitions = new Map(prefab.parameters.map((parameter) => [parameter.id, parameter]))
  const values: Record<string, PrefabParameterValueV2> = {}
  for (const parameter of prefab.parameters) {
    values[parameter.id] = Object.prototype.hasOwnProperty.call(supplied, parameter.id)
      ? supplied[parameter.id]!
      : parameter.defaultValue
  }
  for (const key of Object.keys(supplied)) {
    if (!definitions.has(key))
      throw new SceneGraphV2Error([`prefab instance ${instance.id} supplies unknown parameter ${key}`])
  }
  return values
}

function findVisual(nodes: SceneGraphNodeV2[], path: string[]): VisualNode | undefined {
  let current = nodes
  for (let index = 0; index < path.length; index++) {
    const found = current.find((node) => node.id === path[index])
    if (!found) return undefined
    if (index === path.length - 1) return isVisualNode(found) ? found : undefined
    if (!isGroup(found)) return undefined
    current = found.children
  }
  return undefined
}

function applyPrefabBindings(prefab: PrefabDefinitionV2, values: Record<string, PrefabParameterValueV2>) {
  const nodes = structuredClone(prefab.nodes)
  for (const binding of prefab.bindings) {
    const target = findVisual(nodes, binding.targetPath)
    if (!target)
      throw new SceneGraphV2Error([
        `prefab ${prefab.id} binding target ${binding.targetPath.join("/")} is not a visual node`,
      ])
    Object.assign(target, { [binding.property]: values[binding.parameterId] })
  }
  return nodes
}

/** Expands reusable prefab instances into a stable addressed tree without mutating definitions. */
export function resolveSceneGraphV2(scene: SceneV2, prefabs: PrefabDefinitionV2[]): ResolvedSceneGraphNodeV2[] {
  const byId = validateSceneGraphV2Parts(scene, prefabs)
  const outputCount = { value: 0 }

  const expand = (
    node: SceneGraphNodeV2,
    path: string[],
    prefabStack: string[],
    depth: number,
  ): ResolvedSceneGraphNodeV2 => {
    outputCount.value++
    if (outputCount.value > MAX_EXPANDED_NODES)
      throw new SceneGraphV2Error([`scene ${scene.id} expands beyond ${MAX_EXPANDED_NODES} runtime nodes`])
    const address = { sceneId: scene.id, path }
    if (isVisualNode(node)) {
      const resolvedNode = structuredClone(node)
      resolvedNode.id = nodeAddressKey(address)
      return { kind: "visual", address, node: resolvedNode }
    }

    if (isGroup(node)) {
      return {
        kind: "group",
        address,
        transform: node.transform ? structuredClone(node.transform) : undefined,
        opacity: node.opacity,
        visible: node.visible,
        zIndex: node.zIndex,
        clipPathId: node.clipPathId,
        maskId: node.maskId,
        effects: node.effects ? structuredClone(node.effects) : undefined,
        children: node.children.map((child) => expand(child, [...path, child.id], prefabStack, depth + 1)),
      }
    }

    if (depth > 32 + 16)
      throw new SceneGraphV2Error([`scene ${scene.id} prefab expansion exceeds the maximum nesting depth`])
    const prefab = byId.get(node.prefabId)
    if (!prefab) throw new SceneGraphV2Error([`prefab instance ${node.id} references missing prefab ${node.prefabId}`])
    if (prefabStack.includes(prefab.id))
      throw new SceneGraphV2Error([`prefab expansion cycle detected at ${prefab.id}`])
    const values = parameterValues(node, prefab)
    const sourceNodes = applyPrefabBindings(prefab, values)
    const nextStack = [...prefabStack, prefab.id]
    const children = sourceNodes.map((child) => expand(child, [...path, child.id], nextStack, depth + 1))
    const group: ResolvedGroupV2 = {
      kind: "group",
      address,
      transform: node.transform ? structuredClone(node.transform) : undefined,
      opacity: node.opacity,
      visible: node.visible,
      zIndex: node.zIndex,
      clipPathId: node.clipPathId,
      maskId: node.maskId,
      effects: node.effects ? structuredClone(node.effects) : undefined,
      prefabSourceId: prefab.id,
      resources: prefab.resources ? structuredClone(prefab.resources) : undefined,
      children,
    }
    return group
  }

  return scene.nodes.map((node) => expand(node, [node.id], [], 0))
}
