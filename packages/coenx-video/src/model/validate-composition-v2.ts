import type { RenderProfile, Scene, VisualNode, VideoComposition } from "./types"
import { validateActionsExport, validateSceneInteractions } from "./validate-interactions"
import { RENDER_PROFILES, validateComposition } from "./validate"
import { validateNode } from "./validate-nodes"
import { validateSceneGraphV2 } from "./scene-graph-v2"
import type { PrefabDefinitionV2, SceneGraphNodeV2, VideoCompositionV2 } from "./types-v2"

function collectVisuals(nodes: SceneGraphNodeV2[], output: VisualNode[] = []) {
  for (const node of nodes) {
    if (node.kind === "group") collectVisuals(node.children, output)
    else if (node.kind !== "prefab-instance") output.push(node)
  }
  return output
}

function countDeclarations(nodes: SceneGraphNodeV2[]): number {
  return nodes.reduce((count, node) => count + 1 + (node.kind === "group" ? countDeclarations(node.children) : 0), 0)
}

function validatePrefabNodes(
  prefabs: PrefabDefinitionV2[],
  assets: Record<string, string>,
  fonts: Set<string>,
  issues: string[],
) {
  for (const prefab of prefabs) {
    for (const node of collectVisuals(prefab.nodes)) {
      validateNode(node, issues, "prefab:" + prefab.id, assets, fonts)
    }
  }
}

/**
 * Validates the complete v2 composition contract. Scene-graph-specific checks
 * run first; the shared v1 validator is then used only for composition-level
 * invariants whose wire semantics did not change in v2.
 */
export function validateCompositionV2(
  composition: VideoCompositionV2,
  profile: RenderProfile = RENDER_PROFILES.balanced,
) {
  validateSceneGraphV2(composition)

  const issues: string[] = []
  const assets = composition.assets ?? {}
  const fonts = new Set((composition.fonts ?? []).map((font) => font.family))
  let nodeCount = 0

  const sceneIds = new Set(composition.scenes.map((scene) => scene.id))
  const audioIds = new Set((composition.audio ?? []).map((track) => track.id))
  const allNodeIds = new Set<string>()

  for (const scene of composition.scenes) {
    nodeCount += countDeclarations(scene.nodes)
    const visuals = collectVisuals(scene.nodes)
    const sceneNodeIds = new Set(visuals.map((node) => node.id))
    for (const id of sceneNodeIds) allNodeIds.add(id)
    for (const node of visuals) validateNode(node, issues, scene.id, assets, fonts)

    const compatibilityScene = scene as unknown as Scene
    for (const interaction of scene.interactions ?? []) {
      validateSceneInteractions(interaction, sceneNodeIds, sceneIds, audioIds, issues, compatibilityScene)
    }
  }
  for (const event of composition.timeline ?? []) {
    if (
      !Number.isInteger(event.frame) ||
      event.frame < 0 ||
      event.frame >= composition.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0)
    ) {
      issues.push(`timeline event ${event.id} is outside the composition`)
    }
    validateActionsExport(event.actions, allNodeIds, sceneIds, audioIds, issues)
  }
  for (const prefab of composition.prefabs) {
    nodeCount += countDeclarations(prefab.nodes)
  }
  validatePrefabNodes(composition.prefabs, assets, fonts, issues)
  if (nodeCount > profile.maxNodes) {
    issues.push(`composition exceeds the ${profile.maxNodes} declared-node limit`)
  }

  const legacyProjection = {
    ...composition,
    version: 1,
    timeline: [],
    scenes: composition.scenes.map((scene) => ({
      ...scene,
      nodes: [],
      interactions: [],
      physics: undefined,
      physics3d: undefined,
    })),
  }
  try {
    validateComposition(legacyProjection as unknown as VideoComposition, profile)
  } catch (error) {
    if (error instanceof Error && "issues" in error && Array.isArray(error.issues)) {
      issues.push(...error.issues.filter((issue) => !issue.includes("node limit")))
    } else {
      throw error
    }
  }

  if (issues.length) throw new Error("Invalid v2 composition:\n- " + [...new Set(issues)].join("\n- "))
  return {
    totalFrames: composition.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0),
    nodeCount,
    prefabCount: composition.prefabs.length,
    sceneCount: composition.scenes.length,
  }
}
