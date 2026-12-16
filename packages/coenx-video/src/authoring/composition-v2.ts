import type {
  GroupNodeV2,
  PrefabDefinitionV2,
  PrefabInstanceNodeV2,
  SceneGraphNodeV2,
  SceneV2,
  VideoCompositionV2,
} from "../model/types-v2"
import { validateCompositionV2 } from "../model/validate-composition-v2"

export type CreateCompositionV2Input = Omit<VideoCompositionV2, "version" | "prefabs"> & {
  version?: 2
  prefabs?: PrefabDefinitionV2[]
}

export function createCompositionV2(input: CreateCompositionV2Input): VideoCompositionV2 {
  const composition: VideoCompositionV2 = structuredClone({
    ...input,
    version: 2,
    prefabs: input.prefabs ?? [],
  })
  validateCompositionV2(composition)
  return composition
}

export function createSceneV2(input: SceneV2): SceneV2 {
  return { ...structuredClone(input), nodes: structuredClone(input.nodes) }
}

export function groupV2(input: Omit<GroupNodeV2, "kind">): GroupNodeV2 {
  return { kind: "group", ...structuredClone(input) }
}

export function prefabInstanceV2(
  input: Omit<PrefabInstanceNodeV2, "kind" | "parameters"> & {
    parameters?: PrefabInstanceNodeV2["parameters"]
  },
): PrefabInstanceNodeV2 {
  return { kind: "prefab-instance", ...structuredClone(input), parameters: structuredClone(input.parameters ?? {}) }
}

export function createPrefabV2(
  input: Omit<PrefabDefinitionV2, "schemaVersion"> & { schemaVersion?: 1 },
): PrefabDefinitionV2 {
  return { ...structuredClone(input), schemaVersion: 1 }
}

export function addSceneGraphNodeV2(scene: SceneV2, node: SceneGraphNodeV2): SceneV2 {
  return { ...scene, nodes: [...scene.nodes, structuredClone(node)] }
}
