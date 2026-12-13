import { describe, expect, test } from "bun:test"
import { resolveBookSearchEnginePolicy } from "./book-search-policy"

describe("book_search engine policy", () => {
  test("uses the native sidecar when enabled, installed, and outside cooldown", () => {
    expect(
      resolveBookSearchEnginePolicy(
        { retrieval: { engine: "auto" } },
        { binary: "/tmp/divee-retrieval", blockedUntil: 100 },
        101,
      ),
    ).toEqual({ engine: "auto", useNative: true })
  })

  test("honours the explicit TypeScript engine setting", () => {
    expect(
      resolveBookSearchEnginePolicy(
        { retrieval: { engine: "typescript" } },
        { binary: "/tmp/divee-retrieval", blockedUntil: 0 },
        100,
      ),
    ).toEqual({ engine: "typescript", useNative: false })
  })

  test("falls back to the TypeScript query encoder while native is missing or cooling down", () => {
    expect(
      resolveBookSearchEnginePolicy(
        { retrieval: { engine: "native" } },
        { binary: undefined, blockedUntil: 0 },
        100,
      ).useNative,
    ).toBe(false)

    expect(
      resolveBookSearchEnginePolicy(
        { retrieval: { engine: "auto" } },
        { binary: "/tmp/divee-retrieval", blockedUntil: 200 },
        100,
      ).useNative,
    ).toBe(false)
  })

  test("defaults invalid or missing engine values to auto", () => {
    expect(
      resolveBookSearchEnginePolicy(undefined, { blockedUntil: 0 }, 100),
    ).toEqual({ engine: "auto", useNative: false })
    expect(
      resolveBookSearchEnginePolicy(
        { retrieval: { engine: "not-a-real-engine" } },
        { blockedUntil: 0 },
        100,
      ).engine,
    ).toBe("auto")
  })
})
