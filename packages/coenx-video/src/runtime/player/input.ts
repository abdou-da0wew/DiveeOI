import type { PlayerEvent } from "../../interactive/engine"
import { PlayerInputMetrics } from "./input-metrics"
import { bindKeyboardRouter } from "./keyboard-router"
import { bindPointerRouter } from "./pointer-router"
import type { PlayerInputOptions } from "./input-types"
import { bindWheelRouter } from "./wheel-router"

export type { InteractionBox, PlayerInputOptions } from "./input-types"

export function bindPlayerInput(options: PlayerInputOptions) {
  let activePointers = () => 0
  let disposing = false
  const metrics = new PlayerInputMetrics(options.wrapper, () => activePointers())
  const dispatch = (event: PlayerEvent, inputTime?: number) => {
    const cleanupEvent = disposing && (event.type === "blur" || (event.type === "drag" && event.phase === "cancel"))
    if (options.isDestroyed() && !cleanupEvent) return
    const start = performance.now()
    options.dispatch(event)
    const end = performance.now()
    metrics.recordDispatch(end - start, inputTime === undefined ? 0 : Math.max(0, end - inputTime))
  }
  const routedOptions = { ...options, dispatch, metrics }
  const pointers = bindPointerRouter(routedOptions)
  activePointers = pointers.activePointerCount
  const keyboard = bindKeyboardRouter(routedOptions, pointers)
  const wheel = bindWheelRouter(routedOptions)

  return () => {
    disposing = true
    wheel.dispose()
    keyboard.dispose()
    pointers.dispose()
    metrics.destroy()
  }
}
