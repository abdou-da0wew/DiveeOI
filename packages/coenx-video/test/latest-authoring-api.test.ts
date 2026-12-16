import { describe, expect, it } from "bun:test"
import { createComposition, createCompositionV1 } from "../src/authoring/composition"
import { compileCmlProject } from "../src/format/compiler-latest"
import { compileCmlProjectV1 } from "../src/format/compiler"
import { CompositionMigrationError } from "../src/model/migrate-composition-v2"
import { validateCompositionV2 } from "../src/model/validate-composition-v2"

const input = {
  id: "latest-api",
  title: "Latest API",
  stage: { width: 320, height: 180, fps: 30 },
  scenes: [{ id: "main", durationFrames: 1, background: "#000000", nodes: [], interactions: [] }],
}

const legacyCml = '<coenx id="latest-cml"><scene id="main" frames="1" /></coenx>'

describe("latest authoring API", () => {
  it("writes composition v2 by default and retains an explicit v1 constructor", () => {
    const latest = createComposition(input)
    const legacy = createCompositionV1(input)
    expect(latest.version).toBe(2)
    expect(latest.prefabs).toEqual([])
    expect(legacy.version).toBe(1)
    expect(() => validateCompositionV2(latest)).not.toThrow()
  })

  it("normalizes unversioned and v1 CML to v2 while keeping the explicit v1 compiler", () => {
    expect(compileCmlProject({ markup: legacyCml }).version).toBe(2)
    expect(compileCmlProject({ markup: legacyCml.replace("<coenx ", '<coenx version="1" ') }).version).toBe(2)
    expect(compileCmlProjectV1({ markup: legacyCml }).version).toBe(1)
  })

  it("dispatches the strict v2 dialect through the v2 compiler", () => {
    const source = { markup: '<coenx version="2" id="latest-v2"><scene id="main" frames="1" /></coenx>' }
    expect(compileCmlProject(source).version).toBe(2)
  })

  it("rejects malformed and unsupported CML schema versions", () => {
    expect(() => compileCmlProject({ markup: legacyCml.replace("<coenx ", '<coenx version="one" ') })).toThrow(
      CompositionMigrationError,
    )
    expect(() => compileCmlProject({ markup: legacyCml.replace("<coenx ", '<coenx version="3" ') })).toThrow(
      CompositionMigrationError,
    )
  })
})
