import type { Scene, VisualNode } from "./types"
import type { PrefabResourcesV2, SceneGraphNodeV2 } from "./types-v2"
import { validateSceneMasks } from "./validate-masks"
import { validateScenePaints } from "./validate-paints"
import { validateScenePaths } from "./validate-paths"

function collectScopedNodes(nodes: SceneGraphNodeV2[], output: object[] = []) {
  if (!Array.isArray(nodes)) return output
  for (const node of nodes) {
    if (!node || typeof node !== "object" || Array.isArray(node)) continue
    output.push(node)
    if (node.kind === "group" && Array.isArray(node.children)) collectScopedNodes(node.children, output)
  }
  return output
}

function resourceArray<T>(value: unknown, label: string, issues: string[]): T[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    issues.push(`${label} must be an array`)
    return undefined
  }
  return value.filter((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      issues.push(`${label}[${index}] must be an object`)
      return false
    }
    return true
  }) as T[]
}

/**
 * Validates a scene or prefab's isolated resource namespace. Group and prefab
 * wrapper references are included alongside visual nodes, while nested prefab
 * definitions validate their own independent resource scopes.
 */
export function validateSceneGraphResourceScope(
  resources: PrefabResourcesV2 | undefined,
  scope: string,
  nodes: SceneGraphNodeV2[],
  issues: string[],
) {
  if (resources !== undefined && (resources === null || typeof resources !== "object" || Array.isArray(resources))) {
    issues.push(`${scope} resources must be an object`)
    return
  }

  const masks = resourceArray<NonNullable<Scene["masks"]>[number]>(resources?.masks, `${scope} masks`, issues)?.map(
    (mask, index) => {
      if (mask.shapes !== undefined && !Array.isArray(mask.shapes)) {
        issues.push(`${scope} masks[${index}].shapes must be an array`)
        return { ...mask, shapes: [] }
      }
      return mask
    },
  )

  const safeResources = {
    pathDefinitions: resourceArray<NonNullable<Scene["pathDefinitions"]>[number]>(
      resources?.pathDefinitions,
      `${scope} path definitions`,
      issues,
    ),
    clipPaths: resourceArray<NonNullable<Scene["clipPaths"]>[number]>(
      resources?.clipPaths,
      `${scope} clip paths`,
      issues,
    ),
    masks,
    paints: resourceArray<NonNullable<Scene["paints"]>[number]>(resources?.paints, `${scope} paints`, issues),
  }
  const scene = {
    id: scope,
    durationFrames: 1,
    nodes: collectScopedNodes(nodes) as unknown as VisualNode[],
    ...safeResources,
  } satisfies Scene

  validateScenePaths(scene, issues)
  validateSceneMasks(scene, issues)
  validateScenePaints(scene, issues)
}

export function validatePrefabResources(
  resources: PrefabResourcesV2 | undefined,
  prefabId: string,
  nodes: SceneGraphNodeV2[],
  issues: string[],
) {
  validateSceneGraphResourceScope(resources, `prefab ${prefabId}`, nodes, issues)
}
