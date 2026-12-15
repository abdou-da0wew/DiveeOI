// Coenx Video preview tabs. Generated .coenx4 artifacts are keyed by opaque
// artifact ID; ordinary MP4 previews retain their independent path-based flow.

import { createSignal } from "solid-js"

export interface OpenVideoDetail {
  /** Display-only workspace-relative or artifact virtual path. Never used to read artifacts. */
  path: string
  /** Opaque session-scoped ID for generated Coenx video artifacts. */
  artifactID?: string
  title?: string
}

const [pendingVideoDetail, setPendingVideoDetail] = createSignal<OpenVideoDetail | null>(null)

export { pendingVideoDetail }

export const clearPendingVideoDetail = () => setPendingVideoDetail(null)

export const tabForVideo = (path: string, artifactID?: string) =>
  artifactID ? `video:artifact:${artifactID}` : `video:${path}`

export const videoPathFromTab = (tab: string) =>
  tab.startsWith("video:") && !tab.startsWith("video:artifact:") ? tab.slice(6) : undefined

export const videoArtifactIDFromTab = (tab: string) =>
  tab.startsWith("video:artifact:") ? tab.slice("video:artifact:".length) : undefined

export const videoTabTitle = (path: string) => path.split("/").pop() || path

export function openVideoTab(
  api: {
    open: (tab: string) => unknown | Promise<unknown>
    setActive: (tab: string) => void
  },
  detail: OpenVideoDetail,
) {
  if (!detail.path || (detail.artifactID !== undefined && !detail.artifactID.startsWith("art_"))) return
  setPendingVideoDetail(detail)
  const tab = tabForVideo(detail.path, detail.artifactID)
  void api.open(tab)
  api.setActive(tab)
}
