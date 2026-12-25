import { describe, expect, test } from "bun:test"
import { mapQuadPointToStage, stagePointFromClient, type StageQuad } from "../src/runtime/player/coordinates"

describe("stage coordinate mapping", () => {
  test("maps points through an affine rotated stage quad", () => {
    const quad: StageQuad = {
      p1: { x: 100, y: 50 },
      p2: { x: 100, y: 250 },
      p3: { x: -50, y: 250 },
      p4: { x: -50, y: 50 },
    }
    expect(mapQuadPointToStage({ x: 40, y: 150 }, quad, 320, 180)).toEqual({ x: 160, y: 72 })
  })

  test("inverts perspective projection rather than using the axis-aligned bounds", () => {
    const quad: StageQuad = {
      p1: { x: 10, y: 20 },
      p2: { x: 10, y: 16.75 },
      p3: { x: 9.384615384615385, y: 17.76923076923077 },
      p4: { x: 9.272727272727273, y: 20.90909090909091 },
    }
    const mapped = mapQuadPointToStage({ x: 9.567567567567568, y: 19.66216216216216 }, quad, 320, 180)
    expect(mapped?.x).toBeCloseTo(80, 8)
    expect(mapped?.y).toBeCloseTo(108, 8)
  })

  test("uses browser quad geometry before falling back to a bounding rectangle", () => {
    const quad: StageQuad = {
      p1: { x: 50, y: 40 },
      p2: { x: 50, y: 240 },
      p3: { x: -50, y: 240 },
      p4: { x: -50, y: 40 },
    }
    const element = {
      getBoxQuads: () => [quad],
      getBoundingClientRect: () => ({ left: -50, top: 40, width: 100, height: 200 }),
    } as unknown as Element
    expect(stagePointFromClient(element, 0, 140, 320, 180)).toEqual({ x: 160, y: 90 })
  })

  test("returns undefined for degenerate quads and zero-sized stages", () => {
    const quad: StageQuad = {
      p1: { x: 10, y: 10 },
      p2: { x: 10, y: 10 },
      p3: { x: 10, y: 10 },
      p4: { x: 10, y: 10 },
    }
    expect(mapQuadPointToStage({ x: 10, y: 10 }, quad, 320, 180)).toBeUndefined()
    expect(mapQuadPointToStage({ x: 10, y: 10 }, quad, 0, 180)).toBeUndefined()
  })
})
