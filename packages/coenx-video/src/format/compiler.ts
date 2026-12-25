import { createCompositionV1 } from "../authoring/composition"
import { isBundledFontFamily } from "../fonts/catalog"
import type { Easing } from "../model/types"
import type {
  AudioClip,
  ButtonNode,
  ClipPathDefinition,
  CustomFontSpec,
  EllipseNode,
  ImageNode,
  InputNode,
  VideoNode,
  MaskDefinition,
  NodeAnimation,
  LineNode,
  PaintResource,
  PathDefinition,
  PathNode,
  RectNode,
  Scene,
  SceneInteraction,
  SelectNode,
  TextNode,
  VideoComposition,
  VisualNode,
} from "../model/types"
import { compileSceneDefs, elementLocation, paintFromAttribute, parsePathD } from "./defs"
import { parseFilterAttribute } from "../render/effects"
import { childElements, elementText, parseCmlMarkup, type CmlElement } from "./markup"
import { parseCoenxScript } from "./script"
import { parseCmlStylesheet, stylesForElement, type CmlStyles, type CmlStyleRule } from "./style"

export interface CmlProjectSource {
  markup: string
  styles?: string
  script?: string
}

function number(value: string | undefined, fallback: number, label: string) {
  if (value === undefined) return fallback
  const parsed = Number(value.replace(/px$/, ""))
  if (!Number.isFinite(parsed)) throw new Error(`Coenx compiler: ${label} must be a finite number`)
  return parsed
}

export function durationFrames(element: CmlElement, fps: number) {
  if (element.attributes.frames) return Math.round(number(element.attributes.frames, 1, "scene frames"))
  const duration = element.attributes.duration ?? "5s"
  const seconds = duration.endsWith("s")
    ? number(duration.slice(0, -1), 5, "scene duration")
    : number(duration, 5, "scene duration")
  return Math.max(1, Math.round(seconds * fps))
}

export function selectorValues(element: CmlElement, rules: CmlStyleRule[]): CmlStyles {
  return { ...stylesForElement(element, rules), ...element.attributes }
}

function value(values: CmlStyles, ...keys: string[]) {
  for (const key of keys) if (values[key] !== undefined) return values[key]
  return undefined
}

function numeric(values: CmlStyles, keys: string[], fallback: number) {
  return number(value(values, ...keys), fallback, keys[0])
}

function color(values: CmlStyles, keys: string[], fallback: string | undefined) {
  return value(values, ...keys) ?? fallback
}

function booleanAttribute(values: CmlStyles, name: string) {
  const raw = values[name]
  if (raw === undefined || raw === "false") return false
  if (raw === "true") return true
  throw new Error(`Coenx compiler: ${name} must be true or false`)
}

function animationChildren(element: CmlElement): NodeAnimation[] {
  const allowed = new Set<NodeAnimation["property"]>([
    "x",
    "y",
    "width",
    "height",
    "rotation",
    "scaleX",
    "scaleY",
    "opacity",
    "fontSize",
    "textProgress",
  ])
  return childElements(element, "animate").map((animation) => {
    const property = animation.attributes.property as NodeAnimation["property"]
    if (!allowed.has(property)) throw new Error("Unsupported animated property: " + String(property))
    const from = animation.attributes.from
    const to = animation.attributes.to
    if (!from || !to) throw new Error("Coenx <animate> requires from and to values")
    const start = number(animation.attributes.start, 0, "animation start frame")
    const end = number(animation.attributes.end, 30, "animation end frame")
    const easing = animation.attributes.easing ?? "linear"
    const EASINGS = [
      "linear",
      "ease-in",
      "ease-out",
      "ease-in-out",
      "step",
      "back-out",
      "back-in-out",
      "expo-out",
      "expo-in-out",
      "elastic-out",
      "bounce-out",
    ]
    if (!EASINGS.includes(easing)) {
      throw new Error("Unsupported animation easing: " + easing)
    }
    return {
      property,
      keyframes: [
        { frame: start, value: number(from, 0, "animation from"), easing: "linear" },
        {
          frame: end,
          value: number(to, 0, "animation to"),
          easing: easing as Easing,
        },
      ],
    }
  })
}

function nodeBase(
  element: CmlElement,
  values: CmlStyles,
): {
  id: string
  x: number
  y: number
  width: number
  height: number
  rotation?: number
  opacity?: number
  zIndex?: number
  fontFamily?: string
  fontSize?: number
  fontWeight?: number | string
  animations?: TextNode["animations"]
} {
  const id = element.attributes.id
  if (!id) throw new Error(`Coenx <${element.tag}> requires an id`)
  const base = {
    id,
    x: numeric(values, ["x"], 0),
    y: numeric(values, ["y"], 0),
    width: numeric(values, ["width"], 320),
    height: numeric(values, ["height"], element.tag === "text" ? 80 : 120),
    rotation: numeric(values, ["rotation"], 0),
    opacity: numeric(values, ["opacity"], 1),
    zIndex: numeric(values, ["z-index", "zIndex"], 0),
    fontFamily: value(values, "font-family", "fontFamily") ?? "Geist",
    fontSize: numeric(values, ["font-size", "fontSize"], 32),
    fontWeight: value(values, "font-weight", "fontWeight") ?? 500,
    animations: animationChildren(element),
  }
  return base
}

function points(value: string | undefined): LineNode["points"] {
  if (!value) throw new Error("Coenx <line> requires points='x,y; x,y'")
  const parsed = value.split(";").map((pair) => {
    const [x, y] = pair.trim().split(",").map(Number)
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Coenx line points must be finite x,y pairs")
    return [x, y] as const
  })
  if (parsed.length < 2 || parsed.length > 256) throw new Error("Coenx <line> requires 2–256 points")
  return parsed
}

export function nodeFromElement(
  element: CmlElement,
  rules: CmlStyleRule[],
  source: string,
  customFontFamilies: ReadonlySet<string>,
): VisualNode {
  const values = selectorValues(element, rules)
  const base = nodeBase(element, values)
  const fillValue = color(values, ["fill", "background"], "none")
  const fill = paintFromAttribute(fillValue) ?? fillValue
  const stroke = color(values, ["stroke"], "none")
  const strokeWidth = numeric(values, ["stroke-width"], 1)
  const radius = numeric(values, ["border-radius", "radius"], 0)
  const animations = base.animations
  const where = elementLocation(source, element)
  if (!(isBundledFontFamily(base.fontFamily ?? "Geist") || customFontFamilies.has(base.fontFamily ?? "Geist"))) {
    throw new Error(`Font ${base.fontFamily} is not bundled and not declared in <font>${where}`)
  }
  const clipAttribute = value(values, "clip", "clip-path")
  const maskAttribute = value(values, "mask")
  const clipExtras = clipAttribute ? { clipPathId: clipAttribute } : {}
  const maskExtras = maskAttribute ? { maskId: maskAttribute } : {}
  const filterAttribute = value(values, "filter")
  let filterExtras = {}
  if (filterAttribute) {
    try {
      filterExtras = { effects: parseFilterAttribute(filterAttribute) }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Coenx <${element.tag}> filter attribute: ${message}${where}`)
    }
  }

  switch (element.tag) {
    case "rect":
      return {
        kind: "rect",
        ...base,
        ...clipExtras,
        ...maskExtras,
        ...filterExtras,
        fill,
        stroke,
        strokeWidth,
        radius,
      } satisfies RectNode
    case "ellipse":
      return {
        kind: "ellipse",
        ...base,
        ...clipExtras,
        ...maskExtras,
        ...filterExtras,
        fill,
        stroke,
        strokeWidth,
      } satisfies EllipseNode
    case "line":
      return {
        kind: "line",
        ...base,
        ...clipExtras,
        ...maskExtras,
        ...filterExtras,
        points: points(value(values, "points")),
        stroke: color(values, ["stroke"], "#ffffff")!,
        strokeWidth,
      } satisfies LineNode
    case "path": {
      const inlineD = element.attributes.d
      const pathRef = value(values, "path-ref", "pathRef")
      if (!inlineD && !pathRef) throw new Error(`Coenx <path> requires d or path-ref${where}`)
      return {
        kind: "path",
        ...base,
        ...clipExtras,
        ...maskExtras,
        ...filterExtras,
        ...(inlineD ? { commands: parsePathD(inlineD) } : { pathRef }),
        ...(value(values, "fill-rule") ? { fillRule: value(values, "fill-rule") as "nonzero" | "evenodd" } : {}),
        fill,
        stroke,
        strokeWidth,
        ...(value(values, "line-cap") ? { lineCap: value(values, "line-cap") as "butt" | "round" | "square" } : {}),
        ...(value(values, "line-join") ? { lineJoin: value(values, "line-join") as "miter" | "round" | "bevel" } : {}),
      } satisfies PathNode
    }
    case "text": {
      const fontFamily = value(values, "font-family", "fontFamily") ?? "Geist"
      if (!isBundledFontFamily(fontFamily) && !customFontFamilies.has(fontFamily))
        throw new Error(`Font ${fontFamily} is not bundled and not declared in <font>`)
      return {
        kind: "text",
        ...base,
        ...filterExtras,
        text: elementText(element) || value(values, "text") || "",
        color: color(values, ["color", "fill"], "#ffffff"),
        align: (value(values, "text-align", "align") as TextNode["align"]) ?? "center",
        lineHeight: numeric(values, ["line-height", "lineHeight"], 0),
        ...(values["count-to"] !== undefined || values.countTo !== undefined
          ? {
              countFrom: numeric(values, ["count-from", "countFrom"], 0),
              countTo: numeric(values, ["count-to", "countTo"], 0),
              countDecimals: numeric(values, ["count-decimals", "countDecimals"], 0),
              ...(values["count-prefix"] !== undefined || values.countPrefix !== undefined
                ? { countPrefix: values["count-prefix"] ?? values.countPrefix }
                : {}),
              ...(values["count-suffix"] !== undefined || values.countSuffix !== undefined
                ? { countSuffix: values["count-suffix"] ?? values.countSuffix }
                : {}),
            }
          : {}),
        animations,
      } satisfies TextNode
    }
    case "image": {
      const asset = value(values, "asset", "src")
      if (!asset) throw new Error("Coenx <image> requires asset or src")
      return {
        kind: "image",
        ...base,
        ...filterExtras,
        asset,
        alt: values.alt,
        fit: (values.fit ?? "contain") as ImageNode["fit"],
      } satisfies ImageNode
    }
    case "video": {
      const asset = value(values, "asset", "src")
      if (!asset) throw new Error("Coenx <video> requires asset or src")
      const sourceStart = numeric(values, ["source-start", "sourceStart"], 0)
      const playbackRate = numeric(values, ["playback-rate", "playbackRate"], 1)
      if (sourceStart < 0) throw new Error(`Coenx <video> source-start must be >= 0${where}`)
      if (playbackRate <= 0 || playbackRate > 4)
        throw new Error(`Coenx <video> playback-rate must be in 0.1..4${where}`)
      return {
        kind: "video",
        ...base,
        ...filterExtras,
        asset,
        alt: values.alt,
        fit: (values.fit ?? "contain") as VideoNode["fit"],
        sourceStartSeconds: sourceStart,
        playbackRate,
      } satisfies VideoNode
    }
    case "button": {
      const fillValue = color(values, ["fill", "background"], "#315fe8")
      const buttonFill = paintFromAttribute(fillValue) ?? fillValue
      return {
        kind: "button",
        ...base,
        ...filterExtras,
        text: elementText(element) || value(values, "text") || "",
        fill: buttonFill,
        color: color(values, ["color"], "#ffffff"),
        borderColor: color(values, ["stroke", "border-color"], "none"),
        radius,
        disabled: booleanAttribute(values, "disabled"),
        ariaLabel: values["aria-label"] ?? values.label,
        description: values.description,
      } satisfies ButtonNode
    }
    case "input": {
      if (!values.bind) throw new Error("Coenx <input> requires bind")
      const direction = value(values, "dir", "direction")
      if (direction !== undefined && direction !== "ltr" && direction !== "rtl" && direction !== "auto") {
        throw new Error("Coenx <input> dir must be ltr, rtl or auto")
      }
      const inputType = values.type === "number" ? "number" : "text"
      if (values.type !== undefined && values.type !== "number" && values.type !== "text") {
        throw new Error("Coenx <input> type must be text or number")
      }
      return {
        kind: "input",
        ...base,
        bind: values.bind,
        placeholder: values.placeholder,
        label: values.label,
        inputType,
        multiline: booleanAttribute(values, "multiline"),
        direction: direction as InputNode["direction"],
        required: booleanAttribute(values, "required"),
        disabled: booleanAttribute(values, "disabled"),
        description: values.description,
      } satisfies InputNode
    }
    case "select": {
      if (!values.bind) throw new Error("Coenx <select> requires bind")
      const options = childElements(element, "option").map((option) => ({
        value: option.attributes.value ?? elementText(option),
        label: option.attributes.label ?? elementText(option),
      }))
      return {
        kind: "select",
        ...base,
        bind: values.bind,
        options,
        placeholder: values.placeholder,
        required: booleanAttribute(values, "required"),
        disabled: booleanAttribute(values, "disabled"),
        description: values.description,
      } satisfies SelectNode
    }
    default:
      throw new Error(`Unsupported Coenx visual element <${element.tag}>`)
  }
}

export function audioFromElement(element: CmlElement, fps: number): AudioClip {
  const id = element.attributes.id
  const source = element.attributes.src
  if (!id || !source) throw new Error("Coenx <audio> requires id and src")
  const startFrame = number(element.attributes.start, 0, "audio start")
  const duration = element.attributes.duration ?? "5s"
  const seconds = duration.endsWith("s")
    ? number(duration.slice(0, -1), 5, "audio duration")
    : number(duration, 5, "audio duration")
  const kind = element.attributes.kind
  if (kind !== "music" && kind !== "voiceover" && kind !== "sfx") throw new Error(`Unsupported audio kind: ${kind}`)
  return {
    id,
    source,
    kind,
    startFrame,
    durationFrames: Math.max(1, Math.round(seconds * fps)),
    volume: number(element.attributes.volume, 1, "audio volume"),
    loop: element.attributes.loop === "true",
    fadeInFrames: number(element.attributes.fadeIn, 0, "audio fade in"),
    fadeOutFrames: number(element.attributes.fadeOut, 0, "audio fade out"),
  }
}

export function assetMap(root: CmlElement) {
  const assets: Record<string, string> = {}
  for (const element of childElements(root, "asset")) {
    const id = element.attributes.id
    const source = element.attributes.src
    if (!id || !source) throw new Error("Coenx <asset> requires id and src")
    assets[id] = source
  }
  return assets
}

export function sceneInteractions(
  scene: CmlElement,
  index: number,
  interactions: Array<SceneInteraction & { sceneId?: string }>,
) {
  const id = scene.attributes.id ?? "scene-" + (index + 1)
  return interactions
    .filter((item) => (item.sceneId ? item.sceneId === id : index === 0))
    .map(({ sceneId: _sceneId, ...item }) => item)
}

export function compileCmlProjectV1(source: CmlProjectSource): VideoComposition {
  const root = parseCmlMarkup(source.markup)
  const declaredFonts = childElements(root, "font").map((element, index): CustomFontSpec => {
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
  const customFontFamilies = new Set(declaredFonts.map((font) => font.family))
  const rules = parseCmlStylesheet(source.styles ?? "", customFontFamilies)
  const script = parseCoenxScript(source.script ?? "export default { state: {}, events: [] }")
  const width = number(root.attributes.width, 1280, "stage width")
  const height = number(root.attributes.height, 720, "stage height")
  const fps = number(root.attributes.fps, 30, "stage fps")
  const scenes = childElements(root, "scene").map((element, index): Scene => {
    const values = selectorValues(element, rules)
    const id = element.attributes.id ?? `scene-${index + 1}`
    let resources: {
      pathDefinitions: PathDefinition[]
      clipPaths: ClipPathDefinition[]
      masks: MaskDefinition[]
      paints: PaintResource[]
    }
    let nodes: VisualNode[]
    try {
      const defs = childElements(element, "defs")[0]
      resources = defs ? compileSceneDefs(defs) : { pathDefinitions: [], clipPaths: [], masks: [], paints: [] }
      nodes = childElements(element)
        .filter((child) => child.tag !== "animate" && child.tag !== "defs")
        .map((child) => nodeFromElement(child, rules, source.markup, customFontFamilies))
    } catch (error) {
      const where = elementLocation(source.markup, element)
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(where && !message.includes("(line") ? `${message}${where}` : message)
    }
    return {
      id,
      durationFrames: durationFrames(element, fps),
      background: color(values, ["background", "fill"], root.attributes.background ?? "#090d15"),
      nodes,
      ...(resources.pathDefinitions.length ? { pathDefinitions: resources.pathDefinitions } : {}),
      ...(resources.clipPaths.length ? { clipPaths: resources.clipPaths } : {}),
      ...(resources.masks.length ? { masks: resources.masks } : {}),
      ...(resources.paints.length ? { paints: resources.paints } : {}),
      interactions: sceneInteractions(element, index, script.interactions),
    }
  })
  if (!scenes.length) throw new Error("Coenx project must contain at least one <scene>")
  const audio = childElements(root, "audio").map((element) => audioFromElement(element, fps))
  const assets = assetMap(root)
  const citations = childElements(root, "citation").map((element) => ({
    bookId: element.attributes.bookId ?? "",
    passageId: element.attributes.passageId ?? "",
    title: element.attributes.title,
    quote: element.attributes.quote,
    page: element.attributes.page ? number(element.attributes.page, 0, "citation page") : undefined,
  }))
  if (root.attributes.mode === "education") {
    if (!root.attributes.objective?.trim()) throw new Error("Educational CML requires an objective")
    if (!citations.length || citations.some((item) => !item.bookId || !item.passageId)) {
      throw new Error("Educational CML requires real bookId and passageId citation attributes")
    }
  }
  const provenance =
    root.attributes.mode === "education"
      ? { mode: "education" as const, learningObjective: root.attributes.objective, citations }
      : { mode: "general" as const }

  const composition = createCompositionV1({
    id: root.attributes.id ?? "coenx-project",
    title: root.attributes.title ?? "Coenx video",
    stage: { width, height, fps, background: root.attributes.background },
    scenes,
    audio,
    initialState: script.state,
    assets,
    ...(declaredFonts.length ? { fonts: declaredFonts } : {}),
    provenance,
  })
  return composition
}
