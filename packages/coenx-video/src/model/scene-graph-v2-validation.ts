import {
  collectPrefabReferences,
  findPrefabTarget,
  isBindableProperty,
  isVisualNode,
  parameterValueMatches,
  propertyType,
  supportsProperty,
} from "./scene-graph-v2-prefab-utils"
import { validatePrefabResources, validateSceneGraphResourceScope } from "./scene-graph-v2-resource-validation"
import { validateEffectChain } from "./validate-effects"
import { validateSceneGraphDomainV2 } from "./validate-scene-v2-domain"
import { validatePublicCompositionFieldsV2 } from "./validate-public-composition-v2"
import type {
  GroupNodeV2,
  PrefabDefinitionV2,
  PrefabInstanceNodeV2,
  SceneGraphNodeV2,
  SceneV2,
  VideoCompositionV2,
} from "./types-v2"

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/
const MAX_TREE_DEPTH = 32
const MAX_PREFAB_DEPTH = 16
const MAX_DECLARED_NODES = 50_000

export class SceneGraphV2Error extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid v2 scene graph:\n- ${issues.join("\n- ")}`)
    this.name = "SceneGraphV2Error"
  }
}

function isGroup(node: SceneGraphNodeV2): node is GroupNodeV2 {
  return node.kind === "group"
}

function isPrefabInstance(node: SceneGraphNodeV2): node is PrefabInstanceNodeV2 {
  return node.kind === "prefab-instance"
}

function validateContainerFields(node: GroupNodeV2 | PrefabInstanceNodeV2, scope: string, issues: string[]) {
  if (node.transform) {
    for (const key of ["x", "y", "rotation", "scaleX", "scaleY"] as const) {
      const value = node.transform[key]
      if (value !== undefined && !Number.isFinite(value)) issues.push(`${scope} has an invalid ${key} transform`)
    }
  }
  if (node.opacity !== undefined && (!Number.isFinite(node.opacity) || node.opacity < 0 || node.opacity > 1))
    issues.push(`${scope} opacity must be between 0 and 1`)
  if (node.visible !== undefined && typeof node.visible !== "boolean") issues.push(`${scope} visible must be a boolean`)
  if (node.zIndex !== undefined && !Number.isFinite(node.zIndex)) issues.push(`${scope} zIndex must be finite`)
  if (node.effects !== undefined) validateEffectChain(`${scope}/${node.id}`, node.effects, issues)
}

function validateNodeList(
  nodes: SceneGraphNodeV2[],
  scope: string,
  issues: string[],
  depth = 0,
  budget = { count: 0 },
) {
  if (!Array.isArray(nodes)) {
    issues.push(`${scope} nodes must be an array`)
    return
  }
  if (depth > MAX_TREE_DEPTH) {
    issues.push(`${scope} exceeds the ${MAX_TREE_DEPTH}-level scene graph depth limit`)
    return
  }
  if (nodes.length > 5_000) issues.push(`${scope} has more than 5000 sibling nodes`)
  const ids = new Set<string>()
  for (const node of nodes) {
    budget.count++
    if (budget.count > MAX_DECLARED_NODES) {
      issues.push(`scene graph declarations exceed ${MAX_DECLARED_NODES} nodes`)
      return
    }
    if (!node || typeof node !== "object") {
      issues.push(`${scope} contains a non-object node`)
      continue
    }
    if (typeof node.id !== "string" || !ID.test(node.id)) issues.push(`${scope} contains an invalid node id`)
    if (ids.has(node.id)) issues.push(`${scope} has duplicate sibling id ${node.id}`)
    ids.add(node.id)
    if (isGroup(node)) {
      validateContainerFields(node, `${scope}/${node.id}`, issues)
      validateNodeList(node.children, `${scope}/${node.id}`, issues, depth + 1, budget)
    } else if (isPrefabInstance(node)) {
      validateContainerFields(node, `${scope}/${node.id}`, issues)
      if (typeof node.prefabId !== "string" || !ID.test(node.prefabId))
        issues.push(`${scope}/${node.id} has an invalid prefab id`)
      if (!node.parameters || typeof node.parameters !== "object" || Array.isArray(node.parameters))
        issues.push(`${scope}/${node.id} parameters must be an object`)
    } else if (!isVisualNode(node)) {
      issues.push(`${scope} contains an unsupported node kind`)
    }
  }
}

function validatePrefabDefinitions(prefabs: PrefabDefinitionV2[], issues: string[], budget = { count: 0 }) {
  if (!Array.isArray(prefabs)) {
    issues.push("composition prefabs must be an array")
    return new Map<string, PrefabDefinitionV2>()
  }
  if (prefabs.length > 512) issues.push("composition has more than 512 prefab definitions")
  const byId = new Map<string, PrefabDefinitionV2>()
  for (const prefab of prefabs) {
    if (!prefab || typeof prefab !== "object") {
      issues.push("composition contains a non-object prefab definition")
      continue
    }
    if (typeof prefab.id !== "string" || !ID.test(prefab.id)) {
      issues.push("invalid prefab id")
      continue
    }
    if (byId.has(prefab.id)) issues.push(`duplicate prefab id ${prefab.id}`)
    byId.set(prefab.id, prefab)
    if (prefab.schemaVersion !== 1) issues.push(`prefab ${prefab.id} has an unsupported definition schema version`)
    validatePrefabResources(prefab.resources, prefab.id, prefab.nodes, issues)
    validateNodeList(prefab.nodes, `prefab ${prefab.id}`, issues, 0, budget)
    if (!Array.isArray(prefab.parameters) || !Array.isArray(prefab.bindings)) {
      issues.push(`prefab ${prefab.id} parameters and bindings must be arrays`)
      continue
    }
    const parameters = new Map<string, PrefabDefinitionV2["parameters"][number]>()
    for (const parameter of prefab.parameters) {
      if (!parameter || typeof parameter !== "object") {
        issues.push(`prefab ${prefab.id} contains an invalid parameter definition`)
        continue
      }
      if (typeof parameter.id !== "string" || !ID.test(parameter.id))
        issues.push(`prefab ${prefab.id} has invalid parameter id`)
      if (parameters.has(parameter.id)) issues.push(`prefab ${prefab.id} has duplicate parameter ${parameter.id}`)
      if (!parameterValueMatches(parameter.type, parameter.defaultValue))
        issues.push(
          `prefab ${prefab.id} parameter ${parameter.id} has a default value that does not match ${parameter.type}`,
        )
      parameters.set(parameter.id, parameter)
    }
    const boundProperties = new Set<string>()
    for (const binding of prefab.bindings) {
      if (!binding || typeof binding !== "object") {
        issues.push(`prefab ${prefab.id} contains an invalid parameter binding`)
        continue
      }
      if (!isBindableProperty(binding.property)) {
        issues.push(`prefab ${prefab.id} has an unsupported binding property`)
        continue
      }
      const parameter = parameters.get(binding.parameterId)
      if (!parameter) {
        issues.push(`prefab ${prefab.id} binding references missing parameter ${binding.parameterId}`)
        continue
      }
      if (parameter.type !== propertyType(binding.property))
        issues.push(
          `prefab ${prefab.id} binding ${binding.parameterId} has an incompatible ${binding.property} property`,
        )
      const targetPath = Array.isArray(binding.targetPath) ? binding.targetPath : []
      const target = findPrefabTarget(prefab.nodes, targetPath)
      if (!target) {
        issues.push(`prefab ${prefab.id} binding target ${targetPath.join("/")} is not a visual node path`)
        continue
      }
      if (!supportsProperty(target, binding.property))
        issues.push(`prefab ${prefab.id} binding target ${targetPath.join("/")} does not support ${binding.property}`)
      const key = `${targetPath.join("/")}:${binding.property}`
      if (boundProperties.has(key)) issues.push(`prefab ${prefab.id} binds ${key} more than once`)
      boundProperties.add(key)
    }
  }
  const dependencies = new Map<string, Set<string>>()
  for (const prefab of prefabs) {
    if (!byId.has(prefab.id)) continue
    const refs = new Set<string>()
    collectPrefabReferences(prefab.nodes ?? [], refs)
    dependencies.set(prefab.id, refs)
    for (const ref of refs) if (!byId.has(ref)) issues.push(`prefab ${prefab.id} references missing prefab ${ref}`)
  }
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (id: string, depth: number) => {
    if (depth > MAX_PREFAB_DEPTH) {
      issues.push(`prefab dependency chain exceeds ${MAX_PREFAB_DEPTH} levels at ${id}`)
      return
    }
    if (visiting.has(id)) {
      issues.push(`prefab dependency cycle detected at ${id}`)
      return
    }
    if (visited.has(id)) return
    visiting.add(id)
    for (const child of dependencies.get(id) ?? []) if (byId.has(child)) visit(child, depth + 1)
    visiting.delete(id)
    visited.add(id)
  }
  for (const prefab of prefabs) if (byId.has(prefab.id)) visit(prefab.id, 1)
  for (const prefab of prefabs) {
    if (byId.has(prefab.id)) validateInstances(prefab.nodes ?? [], `prefab ${prefab.id}`, byId, issues)
  }
  return byId
}

function validateInstanceParameters(
  node: PrefabInstanceNodeV2,
  scope: string,
  prefabs: Map<string, PrefabDefinitionV2>,
  issues: string[],
) {
  const prefab = prefabs.get(node.prefabId)
  if (
    !prefab ||
    !Array.isArray(prefab.parameters) ||
    !node.parameters ||
    typeof node.parameters !== "object" ||
    Array.isArray(node.parameters)
  )
    return
  const definitions = new Map(
    prefab.parameters
      .filter((parameter) => parameter && typeof parameter.id === "string")
      .map((parameter) => [parameter.id, parameter]),
  )
  for (const [key, value] of Object.entries(node.parameters)) {
    const parameter = definitions.get(key)
    if (!parameter) issues.push(`${scope} supplies unknown prefab parameter ${key}`)
    else if (!parameterValueMatches(parameter.type, value))
      issues.push(`${scope} parameter ${key} must be ${parameter.type}`)
  }
}

function validateInstances(
  nodes: SceneGraphNodeV2[],
  scope: string,
  prefabs: Map<string, PrefabDefinitionV2>,
  issues: string[],
) {
  if (!Array.isArray(nodes)) return
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue
    if (isGroup(node)) validateInstances(node.children, `${scope}/${node.id}`, prefabs, issues)
    else if (isPrefabInstance(node)) validateInstanceParameters(node, `${scope}/${node.id}`, prefabs, issues)
  }
}

export function validateSceneGraphV2Parts(scene: SceneV2, prefabs: PrefabDefinitionV2[]) {
  if (!scene || typeof scene !== "object") throw new SceneGraphV2Error(["scene must be an object"])
  const issues: string[] = []
  const budget = { count: 0 }
  const byId = validatePrefabDefinitions(prefabs, issues, budget)
  if (typeof scene.id !== "string" || !ID.test(scene.id)) issues.push("scene has an invalid id")
  validateNodeList(scene.nodes, `scene ${scene?.id ?? "unknown"}`, issues, 0, budget)
  validateSceneGraphResourceScope(scene, `scene ${scene.id}`, scene.nodes, issues)
  validateInstances(scene.nodes, `scene ${scene.id}`, byId, issues)
  validateSceneGraphDomainV2(scene, [...byId.values()], issues)
  const refs = new Set<string>()
  collectPrefabReferences(scene.nodes ?? [], refs)
  for (const ref of refs) if (!byId.has(ref)) issues.push(`scene ${scene.id} references missing prefab ${ref}`)
  if (issues.length) throw new SceneGraphV2Error(issues)
  return byId
}

export function validateSceneGraphV2(composition: VideoCompositionV2) {
  if (!composition || typeof composition !== "object") throw new SceneGraphV2Error(["composition must be an object"])
  if (!Array.isArray(composition.scenes)) throw new SceneGraphV2Error(["composition scenes must be an array"])
  const issues: string[] = []
  validatePublicCompositionFieldsV2(composition, issues)
  const budget = { count: 0 }
  const sceneIds = new Set<string>()
  for (const scene of composition.scenes) {
    if (!scene || typeof scene !== "object") {
      issues.push("composition contains an invalid scene")
      continue
    }
    if (typeof scene.id !== "string" || !ID.test(scene.id)) issues.push("composition contains an invalid scene id")
    if (sceneIds.has(scene.id)) issues.push(`composition has duplicate scene id ${scene.id}`)
    sceneIds.add(scene.id)
  }
  const prefabs = validatePrefabDefinitions(composition.prefabs, issues, budget)
  for (const scene of composition.scenes) {
    if (!scene || typeof scene !== "object") continue
    validateNodeList(scene.nodes, `scene ${scene.id}`, issues, 0, budget)
    validateSceneGraphResourceScope(scene, `scene ${scene.id}`, scene.nodes, issues)
    validateInstances(scene.nodes ?? [], `scene ${scene.id}`, prefabs, issues)
    validateSceneGraphDomainV2(scene, [...prefabs.values()], issues)
    const refs = new Set<string>()
    collectPrefabReferences(scene.nodes ?? [], refs)
    for (const ref of refs) if (!prefabs.has(ref)) issues.push(`scene ${scene.id} references missing prefab ${ref}`)
  }
  if (issues.length) throw new SceneGraphV2Error(issues)
  return { prefabCount: prefabs.size, sceneCount: composition.scenes.length }
}
