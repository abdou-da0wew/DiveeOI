import { collectSceneNodeAddressesV2 } from "./scene-graph-v2-addresses"
import { validateSceneConstraintsV2 } from "./validate-constraints-v2"
import { validatePhysics2DV2 } from "./validate-physics2d-v2"
import { validatePhysics3DV2 } from "./validate-physics3d-v2"
import type { PrefabDefinitionV2, SceneV2 } from "./types-v2"

export function validateSceneGraphDomainV2(scene: SceneV2, prefabs: PrefabDefinitionV2[], issues: string[]) {
  const addresses = collectSceneNodeAddressesV2(scene, prefabs)
  validateSceneConstraintsV2(scene, addresses, issues)
  validatePhysics2DV2(scene, addresses, issues)
  validatePhysics3DV2(scene, addresses, issues)
}
