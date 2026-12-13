// packages/app/src/pages/session/video-side-tabs.tsx
//
// Side-panel bridge for Coenx Video preview tabs. Watches the active
// session's tool parts and opens a `video:<path>` tab in the session tab
// strip when the agent's `coenx_video_export` call completes (same pattern
// as the exam tabs in exam-side-tabs.tsx). Also listens for the manual
// `diveeoi:open-video-preview` window event so previews can be triggered
// from anywhere in the app.

import { createEffect, onCleanup } from "solid-js"
import { useParams } from "@solidjs/router"
import { useSync } from "@/context/sync"
import { useSessionLayout } from "@/pages/session/session-layout"
import { openVideoTab, tabForVideo, type OpenVideoDetail } from "@/pages/session/video-tabs"

type ToolPartLike = {
  type?: string
  tool?: string
  state?: { status?: string; metadata?: unknown }
}

/** Extracts the exported relative path from a completed export tool part. */
function exportedDetailFromMetadata(metadata: unknown): OpenVideoDetail | undefined {
  if (!metadata || typeof metadata !== "object") return
  const record = metadata as Record<string, unknown>
  const path = record.outputPath
  if (typeof path !== "string" || !path.trim()) return
  const artifactID = record.artifactID
  if (artifactID !== undefined && (typeof artifactID !== "string" || !artifactID.startsWith("art_"))) return
  return { path, ...(typeof artifactID === "string" ? { artifactID } : {}) }
}

/** Tools whose completion should auto-open a preview tab for the output file. */
const VIDEO_TOOL_NAMES = new Set(["coenx_video_export", "coenx_video_pack", "coenx_video_lesson"])

export function VideoSidePanelBridge() {
  const params = useParams()
  const { tabs, view } = useSessionLayout()
  const sync = useSync()

  const openDetail = (detail: OpenVideoDetail, sessionID: string | undefined) => {
    if (!sessionID || sessionID !== params.id) return
    view().reviewPanel.open()
    openVideoTab({ open: (tab) => tabs().open(tab), setActive: (tab) => tabs().setActive(tab) }, detail)
  }

  createEffect(() => {
    const manual = (event: Event) => {
      const detail = (event as CustomEvent<OpenVideoDetail>).detail
      if (!detail?.path) return
      openDetail(detail, params.id)
    }
    window.addEventListener("diveeoi:open-video-preview", manual)
    onCleanup(() => window.removeEventListener("diveeoi:open-video-preview", manual))
  })

  // Watch the session message stream for completed coenx_video_export calls.
  createEffect(() => {
    const sessionID = params.id
    if (!sessionID) return
    const messages = sync().data.message[sessionID] ?? []
    for (const message of messages) {
      const parts = sync().data.part[message.id] ?? []
      for (const part of parts as ToolPartLike[]) {
        if (part.type !== "tool" || !VIDEO_TOOL_NAMES.has(part.tool ?? "") || part.state?.status !== "completed")
          continue
        const detail = exportedDetailFromMetadata(part.state.metadata)
        if (!detail) continue
        // Pack/lesson outputs must use the artifact catalog. Do not silently
        // fall back to a host path if the artifact registration is missing.
        if (!detail.artifactID) continue
        const tab = tabForVideo(detail.path, detail.artifactID)
        // Only auto-open the first time per export file per session: once the
        // tab exists, completing calls must not steal focus.
        if (tabs().all().includes(tab)) continue
        openDetail(detail, sessionID)
      }
    }
  })

  return null
}
