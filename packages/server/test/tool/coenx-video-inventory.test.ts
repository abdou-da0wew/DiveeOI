import { describe, expect, test } from "bun:test"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

const root = path.resolve(import.meta.dir, "../../../..")
const read = (relativePath: string) => readFile(path.join(root, relativePath), "utf8")

function serverToolDefinitions(source: string) {
  return [...source.matchAll(/export const (\w+) = Tool\.define\(\s*["'](coenx_video_[a-z_]+)["']/g)].map(
    ([, identifier, name]) => ({ identifier: identifier!, name: name! }),
  )
}

function dbToolNames(sources: string[]) {
  return sources.flatMap((source) =>
    [...source.matchAll(/export const \w+Name = ["'](coenx_video_[a-z_]+)["']/g)].map(([, name]) => name!),
  )
}

describe("Coenx API inventory drift guards", () => {
  test("server definitions, COENX_TOOLS and active registry stay aligned", async () => {
    const source = await read("packages/server/src/tool/coenx-video.ts")
    const sandbox = await read("packages/server/src/tool/coenx-sandbox.ts")
    const registry = await read("packages/server/src/tool/registry.ts")
    const definitions = serverToolDefinitions(source)
    const namesByIdentifier = new Map(definitions.map(({ identifier, name }) => [identifier, name]))
    const aggregateStart = source.indexOf("export const COENX_TOOLS")
    const aggregateEnd = source.indexOf("] as const", aggregateStart)
    const aggregate = source.slice(aggregateStart, aggregateEnd)
    const aggregateIdentifiers = [...aggregate.matchAll(/\b(Coenx(?:Video|Sandbox)\w*Tool)\b/g)].map(([, name]) => name!).sort()
    const registeredIdentifiers = [...registry.matchAll(/Tool\.init\(yield\* (Coenx(?:Video|Sandbox)\w+Tool)\)/g)].map(([, name]) => name!).sort()

    expect(definitions).toHaveLength(10)
    expect(aggregateIdentifiers).toEqual(definitions.map(({ identifier }) => identifier).sort().concat("CoenxSandboxExecTool").sort())
    expect(registeredIdentifiers).toEqual(aggregateIdentifiers)
    expect(sandbox).toContain("Tool.define(")
    expect(sandbox).toContain('"coenx_sandbox_exec"')
  })

  test("DB session-runner tools are active and match the documented inventory", async () => {
    const files = [
      "coenx-video.ts",
      "coenx-video-inspect.ts",
      "coenx-video-render.ts",
      "coenx-video-pack.ts",
      "coenx-video-lesson.ts",
    ]
    const sources = await Promise.all(files.map((file) => read("packages/db/src/tool/" + file)))
    const names = dbToolNames(sources).sort()
    const builtins = await read("packages/db/src/tool/builtins.ts")
    const locationLayer = await read("packages/db/src/location-layer.ts")
    const docs = await read("docs/coenx-video.md")
    const inventory = docs.split("## Tool registries and API inventory")[1]?.split("## Capability source of truth")[0] ?? ""
    const tick = String.fromCharCode(96)
    const documented = [...inventory.matchAll(new RegExp(tick + "(coenx_video_[a-z_]+)" + tick, "g"))].map(([, name]) => name!).sort()

    expect(names).toHaveLength(9)
    expect(builtins).toContain("CoenxVideoInspectTool.layer")
    expect(builtins).toContain("CoenxVideoRenderTool.layer")
    expect(locationLayer).toContain("BuiltInTools.locationLayer")
    expect([...new Set(documented)]).toEqual(
      [...new Set([...names, ...serverToolDefinitions(await read("packages/server/src/tool/coenx-video.ts")).map(({ name }) => name)])].sort(),
    )
  })

  test("workspace skill mirrors match the bundled skill index and docs count", async () => {
    const skillDirectories = await readdir(path.join(root, ".agents/skills"), { withFileTypes: true })
    const projectSkills = (
      await Promise.all(
        skillDirectories.filter((entry) => entry.isDirectory()).map(async (entry) => {
          try {
            await readFile(path.join(root, ".agents/skills", entry.name, "SKILL.md"))
            return entry.name
          } catch {
            return undefined
          }
        }),
      )
    ).filter((name): name is string => Boolean(name)).sort()
    const bundle = await read("packages/db/src/plugin/skill/bundled/coenx-video/index.ts")
    const bundledSkills = [...bundle.matchAll(/\bname: "(coenx-video[^"]*)"/g)].map(([, name]) => name!).sort()
    const skillReadme = await read(".agents/skills/README.md")
    const docs = await read("docs/coenx-video.md")

    expect(projectSkills).toHaveLength(20)
    expect(bundledSkills).toEqual(projectSkills)
    expect(skillReadme).toContain("The 20 skills")
    expect(docs).toContain("Both currently contain 20 skills")
  })

  test("server guidance does not instruct agents to call tools absent from its registry", async () => {
    const source = await read("packages/server/src/tool/coenx-video.ts")
    expect(source).not.toContain("via coenx_video_reference")
    expect(source).not.toContain("then coenx_video_preview")
    expect(source).toContain("coenx_video_check_frame")
  })
})
