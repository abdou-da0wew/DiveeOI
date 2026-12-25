import { stagePointFromClient } from "./coordinates"
import type { RoutedPlayerInputOptions } from "./input-types"
import { isDisabledSemanticNode, isEditableTarget, isSemanticTarget } from "./input-target"
import { resolveInputTarget } from "./input-hit-test"

function deltaScale(event: WheelEvent, pageHeight: number) {
  if (event.deltaMode === 1) return 16
  if (event.deltaMode === 2) return pageHeight
  return 1
}

export function bindWheelRouter(options: RoutedPlayerInputOptions) {
  const { wrapper, stageElement, stage, engine } = options

  function wheel(event: WheelEvent) {
    if (options.isDestroyed() || isSemanticTarget(event.target) || isEditableTarget(event.target)) return
    const point = stagePointFromClient(stageElement, event.clientX, event.clientY, stage.width, stage.height)
    if (!point) return
    const rect = stageElement.getBoundingClientRect()
    const scale = deltaScale(event, rect.height)
    const pixelX = event.deltaX * scale
    const pixelY = event.deltaY * scale
    const nextX = stagePointFromClient(stageElement, event.clientX + pixelX, event.clientY, stage.width, stage.height)
    const nextY = stagePointFromClient(stageElement, event.clientX, event.clientY + pixelY, stage.width, stage.height)
    const deltaX = nextX ? nextX.x - point.x : 0
    const deltaY = nextY ? nextY.y - point.y : 0
    const resolvedTarget = resolveInputTarget(event, point, options.interactionBoxes())
    const targetId = resolvedTarget && !isDisabledSemanticNode(wrapper, resolvedTarget) ? resolvedTarget : undefined
    const handled = engine.currentScene.interactions?.some(({ trigger }) => {
      if (trigger.type !== "wheel") return false
      if (trigger.targetId && trigger.targetId !== targetId) return false
      if (trigger.axis === "x" && Math.abs(deltaX) <= Math.abs(deltaY)) return false
      if (trigger.axis === "y" && Math.abs(deltaY) < Math.abs(deltaX)) return false
      if (trigger.direction === "up" && deltaY >= 0) return false
      if (trigger.direction === "down" && deltaY <= 0) return false
      if (trigger.direction === "left" && deltaX >= 0) return false
      if (trigger.direction === "right" && deltaX <= 0) return false
      return true
    })

    options.dispatch({ type: "wheel", targetId, x: point.x, y: point.y, deltaX, deltaY }, event.timeStamp)
    if (handled && event.cancelable) event.preventDefault()
  }

  wrapper.addEventListener("wheel", wheel, { passive: false })
  return { dispose: () => wrapper.removeEventListener("wheel", wheel) }
}
