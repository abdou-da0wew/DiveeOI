import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { render } from "solid-js/web"
import { packCoenx } from "@diveeoi/coenx-video/container"
import type { VideoComposition } from "@diveeoi/coenx-video/model"

let CoenxInteractivePanel: typeof import("./coenx-interactive-panel").CoenxInteractivePanel
let mountPlayer: ReturnType<typeof mock>
let responseBase64 = ""
let fixtureRoot = ""

const composition: VideoComposition = {
  version: 1,
  id: "app-viewer-smoke",
  title: "App viewer smoke",
  stage: { width: 320, height: 180, fps: 24 },
  scenes: [{ id: "main", durationFrames: 24, background: "#10131b", nodes: [] }],
}

beforeAll(async () => {
  fixtureRoot = await mkdtemp(path.join(tmpdir(), "coenx-app-viewer-"))
  const outputPath = path.join(fixtureRoot, "fixture.coenx4")
  await packCoenx({ composition, projectRoot: fixtureRoot, outputPath })
  responseBase64 = (await readFile(outputPath)).toString("base64")

  mountPlayer = mock((container: HTMLElement, _mountedComposition: VideoComposition) => {
    container.append(document.createElement("canvas"))
    return { play: mock(), pause: mock(), seek: mock(), destroy: mock() }
  })

  mock.module("@diveeoi/coenx-video/runtime", () => ({ mountInteractivePlayer: mountPlayer }))
  mock.module("@diveeoi/ui/icon-button", () => ({ IconButton: () => null }))
  mock.module("@/context/language", () => ({ useLanguage: () => ({ t: (key: string) => key }) }))
  mock.module("@/context/sdk", () => ({
    useSDK: () => () => ({
      client: {
        file: {
          read: async ({ path: filePath }: { path: string }) => {
            expect(filePath).toBe("artifacts/fixture.coenx4")
            return { data: { type: "binary", content: responseBase64 } }
          },
        },
      },
    }),
  }))

  ;({ CoenxInteractivePanel } = await import("./coenx-interactive-panel"))
})

afterAll(async () => {
  await rm(fixtureRoot, { recursive: true, force: true })
})

describe("Coenx app-side viewer", () => {
  test("fetches a packed .coenx4, decodes it in the app, and mounts the interactive runtime", async () => {
    document.body.replaceChildren()
    const dispose = render(
      () => CoenxInteractivePanel({ path: "artifacts/fixture.coenx4", title: "Fixture" }),
      document.body,
    )

    try {
      for (let attempt = 0; attempt < 50 && mountPlayer.mock.calls.length === 0; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }

      expect(mountPlayer).toHaveBeenCalledTimes(1)
      expect(mountPlayer.mock.calls[0]?.[1]).toMatchObject({ id: "app-viewer-smoke", title: "App viewer smoke" })
      expect(document.querySelector("canvas")).not.toBeNull()
      expect(document.body.firstElementChild?.getAttribute("data-verification-state")).toBe("DRAFT")
      expect(document.body.textContent).toContain("DRAFT")
      expect(document.body.textContent).toContain("artifacts/fixture.coenx4")
    } finally {
      dispose()
      document.body.replaceChildren()
    }
  })
})
