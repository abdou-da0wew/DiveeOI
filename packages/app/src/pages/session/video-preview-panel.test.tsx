import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test"
import { render } from "solid-js/web"

let VideoPreviewPanel: typeof import("./video-preview-panel").VideoPreviewPanel
const artifactRead = mock(async ({ sessionID, artifactID }: { sessionID: string; artifactID: string }) => ({
  data: {
    id: artifactID,
    mimeType: "video/mp4",
    contentBase64: Buffer.from("generated mp4 payload").toString("base64"),
  },
}))
const fileRead = mock(async ({ path }: { path: string }) => ({
  data: {
    type: "binary",
    mimeType: "video/mp4",
    content: Buffer.from(`ordinary file: ${path}`).toString("base64"),
  },
}))

beforeAll(async () => {
  mock.module("@diveeoi/ui/icon-button", () => ({ IconButton: () => null }))
  mock.module("@/context/language", () => ({ useLanguage: () => ({ t: (key: string) => key }) }))
  mock.module("@/context/sdk", () => ({
    useSDK: () => () => ({
      client: {
        artifact: { read: artifactRead },
        file: { read: fileRead },
      },
    }),
  }))
  mock.module("./coenx-interactive-panel", () => ({ CoenxInteractivePanel: () => null }))
  ;({ VideoPreviewPanel } = await import("./video-preview-panel"))
})

afterAll(() => {
  mock.restore()
})

describe("Coenx video preview source", () => {
  test("loads generated MP4 artifacts through the session artifact API", async () => {
    document.body.replaceChildren()
    artifactRead.mockClear()
    fileRead.mockClear()
    const dispose = render(
      () =>
        VideoPreviewPanel({
          path: "/artifacts/render.mp4",
          artifactID: "art_video_preview",
          sessionID: "ses_video_preview",
        }),
      document.body,
    )

    try {
      for (let attempt = 0; attempt < 50 && !document.querySelector("video")?.getAttribute("src"); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      const video = document.querySelector("video")
      expect(artifactRead).toHaveBeenCalledWith({
        sessionID: "ses_video_preview",
        artifactID: "art_video_preview",
      })
      expect(fileRead).not.toHaveBeenCalled()
      expect(video?.getAttribute("src")).toBe(
        `data:video/mp4;base64,${Buffer.from("generated mp4 payload").toString("base64")}`,
      )
    } finally {
      dispose()
      document.body.replaceChildren()
    }
  })

  test("keeps ordinary user-selected videos on the path-based FileApi", async () => {
    document.body.replaceChildren()
    artifactRead.mockClear()
    fileRead.mockClear()
    const dispose = render(
      () =>
        VideoPreviewPanel({
          path: "renders/manual.mp4",
          sessionID: "ses_video_preview",
        }),
      document.body,
    )

    try {
      for (let attempt = 0; attempt < 50 && !document.querySelector("video")?.getAttribute("src"); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      expect(fileRead).toHaveBeenCalledWith({ path: "renders/manual.mp4" })
      expect(artifactRead).not.toHaveBeenCalled()
      expect(document.querySelector("video")?.getAttribute("src")).toContain("data:video/mp4;base64,")
    } finally {
      dispose()
      document.body.replaceChildren()
    }
  })
})
