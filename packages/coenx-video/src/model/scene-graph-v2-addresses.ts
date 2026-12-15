import type {
  GroupNodeV2,
  NodeAddressV2,
  PrefabDefinitionV2,
  PrefabInstanceNodeV2,
  SceneGraphNodeV2,
  SceneV2,
} from "./types-v2"

export type SceneNodeAddressMapV2 = Map<string, SceneGraphNodeV2>

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/

export function addressPathKeyV2(address: NodeAddressV2) {
  return address.path.join("/")
}

export function collectSceneNodeAddressesV2(scene: SceneV2, prefabs: PrefabDefinitionV2[]): SceneNodeAddressMapV2 {
  const byPrefab = new Map(prefabs.map((prefab) => [prefab.id, prefab]))
  const output: SceneNodeAddressMapV2 = new Map()

  const visit = (node: SceneGraphNodeV2, path: string[], prefabStack: string[]) => {
    output.set(path.join("/"), node)
    if (node.kind === "group") {
      if (!Array.isArray(node.children)) return
      for (const child of node.children) visit(child, [...path, child.id], prefabStack)
      return
    }
    if (node.kind !== "prefab-instance") return

    const instance = node as PrefabInstanceNodeV2
    const definition = byPrefab.get(instance.prefabId)
    if (!definition || !Array.isArray(definition.nodes) || prefabStack.includes(definition.id)) return
    const stack = [...prefabStack, definition.id]
    for (const child of definition.nodes) visit(child, [...path, child.id], stack)
  }

  if (!Array.isArray(scene.nodes)) return output
  for (const node of scene.nodes) {
    if (node && typeof node.id === "string" && ID.test(node.id)) visit(node, [node.id], [])
  }
  return output
}

export function resolveSceneNodeAddressV2(
  address: NodeAddressV2,
  sceneId: string,
  nodes: SceneNodeAddressMapV2,
): SceneGraphNodeV2 | undefined {
  if (
    !address ||
    address.sceneId !== sceneId ||
    !Array.isArray(address.path) ||
    address.path.length < 1 ||
    address.path.length > 48 ||
    address.path.some((segment) => typeof segment !== "string" || !ID.test(segment))
  )
    return undefined
  return nodes.get(addressPathKeyV2(address))
}

export function isGroupNodeV2(node: SceneGraphNodeV2 | undefined): node is GroupNodeV2 {
  return node?.kind === "group"
}
