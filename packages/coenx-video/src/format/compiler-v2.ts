import { createCompositionV2 } from "../authoring/composition-v2"
import type { AudioClip, CustomFontSpec, SceneInteraction } from "../model/types"
import type {
  GroupNodeV2,
  PrefabDefinitionV2,
  PrefabParameterValueV2,
  SceneGraphNodeV2,
  SceneV2,
  VideoCompositionV2,
} from "../model/types-v2"
import { compileSceneDefs, elementLocation } from "./defs"
import {
  assetMap,
  audioFromElement,
  durationFrames,
  nodeFromElement,
  sceneInteractions,
  selectorValues,
  type CmlProjectSource,
} from "./compiler"
import { childElements, elementText, parseCmlMarkup, type CmlElement } from "./markup"
import { parseCoenxScript } from "./script"
import { parseCmlStylesheet } from "./style"

function number(value: string | undefined, fallback: number, label: string) {
  if (value === undefined) return fallback
  const parsed = Number(value.replace(/px$/, ""))
  if (!Number.isFinite(parsed)) throw new Error(`Coenx compiler: ${label} must be a finite number`)
  return parsed
}

function jsonValue<T>(raw: string | undefined, label: string, fallback: T): T {
  if (raw === undefined || !raw.trim()) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new Error(`Coenx <${label}> contains invalid JSON`)
  }
}

function scalarDefault(type: string, raw: string | undefined, label: string): PrefabParameterValueV2 {
  if (raw === undefined) throw new Error(`Coenx <parameter ${label}> requires a default value`)
  if (type === "string") return raw
  if (type === "number") {
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) throw new Error(`Coenx <parameter ${label}> default must be finite`)
    return parsed
  }
  if (type === "boolean" && (raw === "true" || raw === "false")) return raw === "true"
  throw new Error(`Coenx <parameter ${label}> has an unsupported type/default pair`)
}

function groupTransform(element: CmlElement): GroupNodeV2["transform"] {
  const attributes = element.attributes
  const transform = {
    ...(attributes.x === undefined ? {} : { x: number(attributes.x, 0, "group x") }),
    ...(attributes.y === undefined ? {} : { y: number(attributes.y, 0, "group y") }),
    ...(attributes.rotation === undefined ? {} : { rotation: number(attributes.rotation, 0, "group rotation") }),
    ...(attributes.scaleX === undefined ? {} : { scaleX: number(attributes.scaleX, 1, "group scaleX") }),
    ...(attributes.scaleY === undefined ? {} : { scaleY: number(attributes.scaleY, 1, "group scaleY") }),
  }
  return Object.keys(transform).length ? transform : undefined
}

function compileGraphNode(
  element: CmlElement,
  rules: Parameters<typeof nodeFromElement>[1],
  source: string,
  fonts: ReadonlySet<string>,
): SceneGraphNodeV2 {
  if (element.tag === "group") {
    const id = element.attributes.id
    if (!id) throw new Error("Coenx <group> requires an id")
    const children = childElements(element)
      .filter((child) => child.tag !== "animate" && child.tag !== "defs")
      .map((child) => compileGraphNode(child, rules, source, fonts))
    return {
      kind: "group",
      id,
      children,
      ...(groupTransform(element) ? { transform: groupTransform(element) } : {}),
      ...(element.attributes.opacity === undefined
        ? {}
        : { opacity: number(element.attributes.opacity, 1, "group opacity") }),
      ...(element.attributes.visible === undefined ? {} : { visible: element.attributes.visible === "true" }),
      ...(element.attributes["z-index"] === undefined
        ? {}
        : { zIndex: number(element.attributes["z-index"], 0, "group z-index") }),
      ...(element.attributes.clip ? { clipPathId: element.attributes.clip } : {}),
      ...(element.attributes.mask ? { maskId: element.attributes.mask } : {}),
      ...(element.attributes.effects ? { effects: jsonValue(element.attributes.effects, "group", []) } : {}),
    }
  }
  if (element.tag === "instance" || element.tag === "prefab-instance") {
    const id = element.attributes.id
    const prefabId = element.attributes.prefab
    if (!id || !prefabId) throw new Error(`Coenx <${element.tag}> requires id and prefab`)
    return {
      kind: "prefab-instance",
      id,
      prefabId,
      parameters: jsonValue(element.attributes.parameters, "instance", {}),
      ...(groupTransform(element) ? { transform: groupTransform(element) } : {}),
      ...(element.attributes.opacity === undefined
        ? {}
        : { opacity: number(element.attributes.opacity, 1, "instance opacity") }),
      ...(element.attributes.visible === undefined ? {} : { visible: element.attributes.visible === "true" }),
      ...(element.attributes["z-index"] === undefined
        ? {}
        : { zIndex: number(element.attributes["z-index"], 0, "instance z-index") }),
      ...(element.attributes.clip ? { clipPathId: element.attributes.clip } : {}),
      ...(element.attributes.mask ? { maskId: element.attributes.mask } : {}),
      ...(element.attributes.effects ? { effects: jsonValue(element.attributes.effects, "instance", []) } : {}),
    }
  }
  return nodeFromElement(element, rules, source, fonts)
}

function compilePrefab(
  element: CmlElement,
  rules: Parameters<typeof nodeFromElement>[1],
  source: string,
  fonts: ReadonlySet<string>,
): PrefabDefinitionV2 {
  const id = element.attributes.id
  if (!id) throw new Error("Coenx <prefab> requires an id")
  const defs = childElements(element, "defs")[0]
  const resources = defs ? compileSceneDefs(defs) : undefined
  const parameters = childElements(element, "parameter").map((parameter) => {
    const parameterId = parameter.attributes.id
    const type = parameter.attributes.type
    if (!parameterId || !type || !["string", "number", "boolean"].includes(type))
      throw new Error(`Coenx <prefab ${id}> parameter needs id and type`)
    return {
      id: parameterId,
      type: type as "string" | "number" | "boolean",
      defaultValue: scalarDefault(type, parameter.attributes.default, parameterId),
    }
  })
  const bindings = childElements(element, "bind").map((binding) => {
    const parameterId = binding.attributes.parameter
    const target = binding.attributes.target
    const property = binding.attributes.property
    if (!parameterId || !target || !property)
      throw new Error(`Coenx <prefab ${id}> binding needs parameter, target and property`)
    return { parameterId, targetPath: target.split("/"), property } as PrefabDefinitionV2["bindings"][number]
  })
  const nodes = childElements(element)
    .filter((child) => !["defs", "parameter", "bind"].includes(child.tag))
    .map((child) => compileGraphNode(child, rules, source, fonts))
  return {
    id,
    schemaVersion: 1,
    nodes,
    parameters,
    bindings,
    ...(resources ? { resources } : {}),
  }
}

function jsonBlock<T>(scene: CmlElement, tag: string, fallback: T): T {
  const element = childElements(scene, tag)[0]
  if (!element) return fallback
  const raw = element.attributes.json ?? elementText(element)
  return jsonValue(raw, tag, fallback)
}

function fontsFromRoot(root: CmlElement): CustomFontSpec[] {
  return childElements(root, "font").map((element, index) => {
    const family = element.attributes.family
    const src = element.attributes.src ?? element.attributes.asset
    if (!family) throw new Error(`Coenx <font> [${index}] requires a family attribute`)
    if (!src) throw new Error(`Coenx <font ${family}> requires a src attribute`)
    const weight = element.attributes.weight
    return {
      family,
      src,
      ...(weight !== undefined ? { weight: Number.isNaN(Number(weight)) ? weight : Number(weight) } : {}),
      ...(element.attributes.style ? { style: element.attributes.style as "normal" | "italic" } : {}),
    }
  })
}

/**
 * Compiles the explicit CML v2 dialect to the same VideoCompositionV2 model
 * returned by the typed builder. JSON-valued domain blocks keep physics and
 * constraint fields lossless while visual/group/prefab syntax remains native CML.
 *
 * Example: <physics2d json='{"stageUnitsPerMeter":100,...}' />.
 */
export function compileCmlProjectV2(source: CmlProjectSource): VideoCompositionV2 {
  const root = parseCmlMarkup(source.markup)
  if (root.attributes.version !== "2") throw new Error('Coenx v2 CML requires root version="2"')

  const declaredFonts = fontsFromRoot(root)
  const customFontFamilies = new Set(declaredFonts.map((font) => font.family))
  const rules = parseCmlStylesheet(source.styles ?? "", customFontFamilies)
  const script = parseCoenxScript(source.script ?? "export default { state: {}, events: [] }")
  const width = number(root.attributes.width, 1280, "stage width")
  const height = number(root.attributes.height, 720, "stage height")
  const fps = number(root.attributes.fps, 30, "stage fps")
  const prefabs = childElements(root, "prefab").map((element) =>
    compilePrefab(element, rules, source.markup, customFontFamilies),
  )

  const scenes = childElements(root, "scene").map((element, index): SceneV2 => {
    const values = selectorValues(element, rules)
    const id = element.attributes.id ?? `scene-${index + 1}`
    try {
      const defs = childElements(element, "defs")[0]
      const resources = defs ? compileSceneDefs(defs) : { pathDefinitions: [], clipPaths: [], masks: [], paints: [] }
      const nodes = childElements(element)
        .filter((child) => !["animate", "defs", "constraints", "physics2d", "physics3d", "physics"].includes(child.tag))
        .map((child) => compileGraphNode(child, rules, source.markup, customFontFamilies))
      const constraints = jsonBlock(element, "constraints", [])
      const physics = jsonBlock(element, "physics2d", jsonBlock(element, "physics", undefined))
      const physics3d = jsonBlock(element, "physics3d", undefined)
      return {
        id,
        durationFrames: durationFrames(element, fps),
        background: values.background ?? values.fill ?? root.attributes.background ?? "#090d15",
        nodes,
        ...(resources.pathDefinitions.length ? { pathDefinitions: resources.pathDefinitions } : {}),
        ...(resources.clipPaths.length ? { clipPaths: resources.clipPaths } : {}),
        ...(resources.masks.length ? { masks: resources.masks } : {}),
        ...(resources.paints.length ? { paints: resources.paints } : {}),
        interactions: sceneInteractions(
          element,
          index,
          script.interactions as Array<SceneInteraction & { sceneId?: string }>,
        ),
        ...(constraints.length ? { constraints } : {}),
        ...(physics ? { physics } : {}),
        ...(physics3d ? { physics3d } : {}),
      } as SceneV2
    } catch (error) {
      const where = elementLocation(source.markup, element)
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(where && !message.includes("(line") ? `${message}${where}` : message)
    }
  })
  if (!scenes.length) throw new Error("Coenx v2 project must contain at least one <scene>")

  const audio: AudioClip[] = childElements(root, "audio").map((element) => audioFromElement(element, fps))
  const assets = assetMap(root)
  const citations = childElements(root, "citation").map((element) => ({
    bookId: element.attributes.bookId ?? "",
    passageId: element.attributes.passageId ?? "",
    title: element.attributes.title,
    quote: element.attributes.quote,
    page: element.attributes.page ? number(element.attributes.page, 0, "citation page") : undefined,
  }))
  const provenance =
    root.attributes.mode === "education"
      ? {
          mode: "education" as const,
          learningObjective: root.attributes.objective,
          citations,
        }
      : { mode: "general" as const }

  if (
    root.attributes.mode === "education" &&
    (!root.attributes.objective?.trim() ||
      !citations.length ||
      citations.some((item) => !item.bookId || !item.passageId))
  ) {
    throw new Error("Educational CML requires an objective and real bookId/passageId citations")
  }

  return createCompositionV2({
    id: root.attributes.id ?? "coenx-project",
    title: root.attributes.title ?? "Coenx video",
    stage: { width, height, fps, background: root.attributes.background },
    scenes,
    audio,
    initialState: script.state,
    assets,
    prefabs,
    ...(declaredFonts.length ? { fonts: declaredFonts } : {}),
    provenance,
  })
}
