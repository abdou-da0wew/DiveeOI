import type { InteractionBox } from "./input-types"
import type { StagePoint } from "./coordinates"

export function resolveInputTarget(event: Event, point: StagePoint | undefined, boxes: Map<string, InteractionBox>) {
  if (event.target instanceof Element) {
    const visual = event.target.closest("[data-coenx-node]")
    if (visual) return visual.getAttribute("data-coenx-node") ?? undefined
  }
  if (!point) return undefined
  return [...boxes.entries()]
    .reverse()
    .find(
      ([, box]) =>
        point.x >= box.x - box.width / 2 &&
        point.x <= box.x + box.width / 2 &&
        point.y >= box.y - box.height / 2 &&
        point.y <= box.y + box.height / 2,
    )?.[0]
}
