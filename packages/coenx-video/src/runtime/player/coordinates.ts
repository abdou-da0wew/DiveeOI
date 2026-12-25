export interface StagePoint {
  x: number
  y: number
}

export interface StageQuad {
  p1: StagePoint
  p2: StagePoint
  p3: StagePoint
  p4: StagePoint
}

interface ProjectiveTransform {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
  g: number
  h: number
}

const EPSILON = 1e-8

function projectiveTransform(quad: StageQuad): ProjectiveTransform | undefined {
  const { p1, p2, p3, p4 } = quad
  const dx1 = p2.x - p3.x
  const dx2 = p4.x - p3.x
  const dx3 = p1.x - p2.x + p3.x - p4.x
  const dy1 = p2.y - p3.y
  const dy2 = p4.y - p3.y
  const dy3 = p1.y - p2.y + p3.y - p4.y

  let g = 0
  let h = 0
  if (Math.abs(dx3) > EPSILON || Math.abs(dy3) > EPSILON) {
    const denominator = dx1 * dy2 - dx2 * dy1
    if (Math.abs(denominator) < EPSILON) return undefined
    g = (dx3 * dy2 - dx2 * dy3) / denominator
    h = (dx1 * dy3 - dx3 * dy1) / denominator
  }

  return {
    a: p2.x - p1.x + g * p2.x,
    b: p4.x - p1.x + h * p4.x,
    c: p1.x,
    d: p2.y - p1.y + g * p2.y,
    e: p4.y - p1.y + h * p4.y,
    f: p1.y,
    g,
    h,
  }
}

/** Maps a viewport point through the inverse projective transform of a stage quad. */
export function mapQuadPointToStage(
  point: StagePoint,
  quad: StageQuad,
  stageWidth: number,
  stageHeight: number,
): StagePoint | undefined {
  if (!(stageWidth > 0 && stageHeight > 0)) return undefined
  const transform = projectiveTransform(quad)
  if (!transform) return undefined

  const x = point.x - transform.c
  const y = point.y - transform.f
  const a = transform.a - point.x * transform.g
  const b = transform.b - point.x * transform.h
  const c = transform.d - point.y * transform.g
  const d = transform.e - point.y * transform.h
  const determinant = a * d - b * c
  if (!Number.isFinite(determinant) || Math.abs(determinant) < EPSILON) return undefined

  const u = (x * d - b * y) / determinant
  const v = (a * y - x * c) / determinant
  if (!Number.isFinite(u) || !Number.isFinite(v)) return undefined
  return { x: u * stageWidth, y: v * stageHeight }
}

type QuadElement = Element & {
  getBoxQuads?: () => Array<StageQuad>
  offsetParent?: Element | null
  offsetLeft?: number
  offsetTop?: number
  offsetWidth?: number
  offsetHeight?: number
}

function transformedHtmlPoint(
  element: HTMLElement,
  clientX: number,
  clientY: number,
  stageWidth: number,
  stageHeight: number,
): StagePoint | undefined {
  const style = getComputedStyle(element)
  if (style.transform === "none") return undefined
  const Matrix = globalThis.DOMMatrix
  const Point = globalThis.DOMPoint
  const parent = element.offsetParent as HTMLElement | null
  if (!Matrix || !Point || !parent || !element.offsetWidth || !element.offsetHeight) return undefined

  const parentRect = parent.getBoundingClientRect()
  const layoutLeft = parentRect.left + parent.clientLeft + element.offsetLeft - parent.scrollLeft
  const layoutTop = parentRect.top + parent.clientTop + element.offsetTop - parent.scrollTop
  const [originXText, originYText] = style.transformOrigin.split(" ")
  const originX = Number.parseFloat(originXText ?? "0") || 0
  const originY = Number.parseFloat(originYText ?? "0") || 0
  const transform = new Matrix(style.transform)
  const inverse = transform.inverse()
  const local = new Point(clientX - layoutLeft - originX, clientY - layoutTop - originY).matrixTransform(inverse)
  if (!Number.isFinite(local.w) || Math.abs(local.w) < EPSILON) return undefined
  const x = (local.x / local.w + originX) / element.offsetWidth
  const y = (local.y / local.w + originY) / element.offsetHeight
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined
  return { x: x * stageWidth, y: y * stageHeight }
}

/**
 * Uses the rendered border quad where available, then inverts the element's
 * CSS matrix on HTML canvas stages. The rect fallback is axis-aligned only.
 */
export function stagePointFromClient(
  element: Element,
  clientX: number,
  clientY: number,
  stageWidth: number,
  stageHeight: number,
): StagePoint | undefined {
  const quadElement = element as QuadElement
  if (typeof quadElement.getBoxQuads === "function") {
    const quad = quadElement.getBoxQuads()[0]
    if (quad) return mapQuadPointToStage({ x: clientX, y: clientY }, quad, stageWidth, stageHeight)
  }

  if (element instanceof HTMLElement) {
    const transformed = transformedHtmlPoint(element, clientX, clientY, stageWidth, stageHeight)
    if (transformed) return transformed
  }

  const rect = element.getBoundingClientRect()
  if (!(rect.width > 0 && rect.height > 0 && stageWidth > 0 && stageHeight > 0)) return undefined
  return {
    x: ((clientX - rect.left) / rect.width) * stageWidth,
    y: ((clientY - rect.top) / rect.height) * stageHeight,
  }
}
