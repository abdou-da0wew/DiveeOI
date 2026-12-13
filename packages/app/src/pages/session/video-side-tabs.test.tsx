import { beforeAll, describe, expect, mock, test } from "bun:test"
import { render } from "solid-js/web"

let VideoSidePanelBridge: typeof import("./video-side-tabs").VideoSidePanelBridge
const open = mock(() => Promise.resolve())
const setActive = mock(() => undefined)
const openReviewPanel = mock(() => undefined)

let toolPart: Record<string, unknown>

beforeAll(async () => {
  mock.module("@solidjs/router", () => ({
    useParams: () => ({ id: "ses_video_bridge_test" }),
  }))
  mock.module("@/context/sync", () => ({
    useSync: () => () => ({
      data: {
        message: { ses_video_bridge_test: [{ id: "msg_video_bridge_test" }] },
        part: {
          msg_video_bridge_test: [toolPart],
        },
      },
    }),
  }))
  mock.module("@/pages/session/session-layout", () => ({
    useSessionLayout: () => ({
      tabs: () => ({ all: () => [], open, setActive }),
      view: () => ({ reviewPanel: { open: openReviewPanel } }),
    }),
  }))
  ;({ VideoSidePanelBridge } = await import("./video-side-tabs"))
})

describe("Coenx artifact agent-event bridge", () => {
  test("opens packed output by opaque artifact ID, never by its workspace path", () => {
    toolPart = {
      type: "tool",
      tool: "coenx_video_pack",
      state: {
        status: "completed",
        metadata: {
          outputPath: "renders/lesson.coenx4",
          artifactID: "art_video_bridge_test",
        },
      },
    }
    open.mockClear()
    setActive.mockClear()
    openReviewPanel.mockClear()
    document.body.replaceChildren()
    const dispose = render(() => VideoSidePanelBridge(), document.body)

    try {
      expect(open).toHaveBeenCalledWith("video:artifact:art_video_bridge_test")
      expect(setActive).toHaveBeenCalledWith("video:artifact:art_video_bridge_test")
      expect(openReviewPanel).toHaveBeenCalledTimes(1)
    } finally {
      dispose()
      document.body.replaceChildren()
    }
  })

  test("does not fall back to a path when a packed tool omits its artifact ID", () => {
    toolPart = {
      type: "tool",
      tool: "coenx_video_pack",
      state: {
        status: "completed",
        metadata: { outputPath: "renders/unregistered.coenx4" },
      },
    }
    open.mockClear()
    setActive.mockClear()
    document.body.replaceChildren()
    const dispose = render(() => VideoSidePanelBridge(), document.body)

    try {
      expect(open).not.toHaveBeenCalled()
      expect(setActive).not.toHaveBeenCalled()
    } finally {
      dispose()
      document.body.replaceChildren()
    }
  })
})
