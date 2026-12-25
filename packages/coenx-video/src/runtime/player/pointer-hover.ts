import type { PlayerEvent } from "../../interactive/engine"
import type { StagePoint } from "./coordinates"

export function createPointerHover(dispatch: (event: PlayerEvent) => void) {
  let target: string | undefined
  let point: StagePoint | undefined

  function set(nextTarget: string | undefined, nextPoint: StagePoint) {
    if (nextTarget === target) return
    if (target) dispatch({ type: "hover", targetId: target, phase: "leave", x: nextPoint.x, y: nextPoint.y })
    if (nextTarget) dispatch({ type: "hover", targetId: nextTarget, phase: "enter", x: nextPoint.x, y: nextPoint.y })
    target = nextTarget
    point = nextPoint
  }

  function clear() {
    if (target && point) dispatch({ type: "hover", targetId: target, phase: "leave", x: point.x, y: point.y })
    target = undefined
    point = undefined
  }

  return { set, clear }
}
