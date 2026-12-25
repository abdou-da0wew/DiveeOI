import { stagePointFromClient } from "./coordinates"
import type { RoutedPlayerInputOptions } from "./input-types"
import { isDisabledSemanticNode, isSemanticTarget } from "./input-target"
import { resolveInputTarget } from "./input-hit-test"
import { PointerRouterState, type PendingMove, type PointerSession } from "./pointer-state"
import { isCaptureNotFound, isPrimaryPointer } from "./pointer-guards"
import { createPointerHover } from "./pointer-hover"

const DRAG_THRESHOLD = 4
const MAX_ACTIVE_POINTERS = 10

export function bindPointerRouter(options: RoutedPlayerInputOptions) {
  const { wrapper, stageElement, stage } = options
  const state = new PointerRouterState()
  const { sessions, targetPointers, pending } = state
  let disposed = false
  const hover = createPointerHover(options.dispatch)
  let suppressedClickTarget: string | undefined
  let suppressClickUntil = 0
  const htmlStage = stageElement as HTMLElement
  const addedTabIndex = stageElement instanceof HTMLElement && !stageElement.hasAttribute("tabindex")
  const previousTouchAction = stageElement instanceof HTMLElement ? htmlStage.style.touchAction : ""
  if (stageElement instanceof HTMLElement) {
    if (addedTabIndex) htmlStage.tabIndex = 0
    htmlStage.style.touchAction = "none"
  }

  const stagePoint = (event: Pick<PointerEvent, "clientX" | "clientY"> | Pick<MouseEvent, "clientX" | "clientY">) =>
    stagePointFromClient(stageElement, event.clientX, event.clientY, stage.width, stage.height)
  const resolveTarget = (event: Event, point: ReturnType<typeof stagePoint>) => {
    const targetId = resolveInputTarget(event, point, options.interactionBoxes())
    return targetId && !isDisabledSemanticNode(wrapper, targetId) ? targetId : undefined
  }

  function releaseCapture(pointerId: number) {
    const captureElement = stageElement as Element & {
      hasPointerCapture?: (id: number) => boolean
      releasePointerCapture?: (id: number) => void
    }
    try {
      if (captureElement.hasPointerCapture?.(pointerId)) captureElement.releasePointerCapture?.(pointerId)
    } catch (error) {
      if (!isCaptureNotFound(error)) throw error
    }
  }

  function processMove(pointerId: number, move: PendingMove) {
    const session = sessions.get(pointerId)
    if (!session) {
      if (move.pointerType !== "touch") hover.set(move.hoverTargetId, move.point)
      return
    }

    session.last = move.point
    if (session.pointerType !== "touch") hover.set(session.targetId, move.point)
    if (!session.dragging) {
      if (Math.hypot(move.point.x - session.origin.x, move.point.y - session.origin.y) < DRAG_THRESHOLD) return
      session.dragging = true
      options.dispatch(
        {
          type: "drag",
          targetId: session.targetId,
          phase: "start",
          x: session.origin.x,
          y: session.origin.y,
          pointerType: session.pointerType,
        },
        move.timeStamp,
      )
    }

    options.dispatch(
      {
        type: "drag",
        targetId: session.targetId,
        phase: "move",
        x: move.point.x - session.grabOffset.x,
        y: move.point.y - session.grabOffset.y,
        pointerType: session.pointerType,
      },
      move.timeStamp,
    )
    options.metrics.recordMoveDispatch()
  }

  function cancelAll() {
    state.cancelAll(
      (session) =>
        options.dispatch({
          type: "drag",
          targetId: session.targetId,
          phase: "cancel",
          x: session.last.x,
          y: session.last.y,
          pointerType: session.pointerType,
        }),
      releaseCapture,
    )
  }

  function pointerDown(event: PointerEvent) {
    suppressedClickTarget = undefined
    if (disposed || options.isDestroyed() || isSemanticTarget(event.target) || !isPrimaryPointer(event)) return
    if (sessions.has(event.pointerId) || sessions.size >= MAX_ACTIVE_POINTERS) return
    const point = stagePoint(event)
    if (!point) return
    const targetId = resolveTarget(event, point)
    if (!targetId || targetPointers.has(targetId)) return
    const box = options.interactionBoxes().get(targetId)
    const session: PointerSession = {
      pointerId: event.pointerId,
      pointerType: event.pointerType || "mouse",
      targetId,
      origin: point,
      last: point,
      grabOffset: box ? { x: point.x - box.x, y: point.y - box.y } : { x: 0, y: 0 },
      dragging: false,
      captured: false,
    }

    try {
      const captureElement = stageElement as Element & { setPointerCapture?: (id: number) => void }
      captureElement.setPointerCapture?.(event.pointerId)
      session.captured = typeof captureElement.setPointerCapture === "function"
    } catch (error) {
      if (!isCaptureNotFound(error)) throw error
    }

    sessions.set(event.pointerId, session)
    targetPointers.set(targetId, event.pointerId)
    const focusableStage = stageElement as HTMLElement
    if (typeof focusableStage.focus === "function" && !isSemanticTarget(document.activeElement)) {
      focusableStage.focus({ preventScroll: true })
    }
    options.metrics.recordPointerEvent()
  }

  function pointerMove(event: PointerEvent) {
    if (disposed || options.isDestroyed() || isSemanticTarget(event.target)) return
    const session = sessions.get(event.pointerId)
    const samples = event.getCoalescedEvents?.() ?? []
    const raw =
      session &&
      options.engine.currentScene.interactions?.some(
        (interaction) =>
          interaction.trigger.type === "drag" &&
          interaction.trigger.targetId === session.targetId &&
          interaction.trigger.raw === true,
      )
    if (raw && session) {
      const batch = samples.length ? samples : [event]
      options.metrics.recordPointerEvent(Math.max(0, batch.length - 1))
      for (const sample of batch) {
        const point = stagePoint(sample)
        if (point)
          processMove(event.pointerId, {
            point,
            pointerType: event.pointerType || "mouse",
            timeStamp: sample.timeStamp || performance.now(),
          })
      }
      return
    }
    const sample = samples[samples.length - 1] ?? event
    const point = stagePoint(sample)
    if (!point) return
    const replaced = pending.has(event.pointerId)
    options.metrics.recordPointerEvent(Math.max(0, samples.length - 1) + (replaced ? 1 : 0))
    state.queueMove(
      event.pointerId,
      {
        point,
        pointerType: event.pointerType || "mouse",
        hoverTargetId: event.pointerType === "touch" ? undefined : resolveTarget(event, point),
        timeStamp: sample.timeStamp || performance.now(),
      },
      processMove,
      disposed,
    )
  }

  function pointerUp(event: PointerEvent) {
    options.metrics.recordPointerEvent()
    const session = sessions.get(event.pointerId)
    if (!session) return
    state.flush(processMove, event.pointerId)
    const point = stagePoint(event) ?? session.last
    if (session.dragging) {
      options.dispatch(
        {
          type: "drag",
          targetId: session.targetId,
          phase: "end",
          x: point.x - session.grabOffset.x,
          y: point.y - session.grabOffset.y,
          pointerType: session.pointerType,
        },
        event.timeStamp,
      )
      suppressedClickTarget = session.targetId
      suppressClickUntil = performance.now() + 500
    }
    state.removeSession(event.pointerId, releaseCapture)
  }

  function pointerCancel(event: PointerEvent) {
    options.metrics.recordPointerEvent()
    const session = sessions.get(event.pointerId)
    if (!session) return
    state.flush(processMove, event.pointerId)
    if (session.dragging) {
      options.dispatch(
        {
          type: "drag",
          targetId: session.targetId,
          phase: "cancel",
          x: session.last.x,
          y: session.last.y,
          pointerType: session.pointerType,
        },
        event.timeStamp,
      )
    }
    if (event.type === "lostpointercapture") state.removeSession(event.pointerId, () => {})
    else state.removeSession(event.pointerId, releaseCapture)
  }

  function pointerOut(event: PointerEvent) {
    options.metrics.recordPointerEvent()
    if (
      event.pointerType === "touch" ||
      (event.relatedTarget instanceof Node && stageElement.contains(event.relatedTarget))
    )
      return
    if (sessions.has(event.pointerId)) return
    hover.clear()
  }

  function click(event: MouseEvent) {
    if (disposed || options.isDestroyed() || isSemanticTarget(event.target)) return
    const point = stagePoint(event)
    if (!point) return
    const targetId = resolveTarget(event, point)
    if (targetId && targetId === suppressedClickTarget && performance.now() < suppressClickUntil) {
      suppressedClickTarget = undefined
      return
    }
    suppressedClickTarget = undefined
    if (targetId) options.dispatch({ type: "click", targetId, x: point.x, y: point.y }, event.timeStamp)
  }

  wrapper.addEventListener("pointerdown", pointerDown)
  wrapper.addEventListener("pointermove", pointerMove)
  wrapper.addEventListener("pointerup", pointerUp)
  wrapper.addEventListener("pointercancel", pointerCancel)
  wrapper.addEventListener("lostpointercapture", pointerCancel)
  wrapper.addEventListener("pointerout", pointerOut)
  wrapper.addEventListener("click", click)
  wrapper.addEventListener("pointerdown", options.unlockAudio, { once: true })

  function dispose() {
    disposed = true
    cancelAll()
    hover.clear()
    wrapper.removeEventListener("pointerdown", pointerDown)
    wrapper.removeEventListener("pointerdown", options.unlockAudio)
    wrapper.removeEventListener("pointermove", pointerMove)
    wrapper.removeEventListener("pointerup", pointerUp)
    wrapper.removeEventListener("pointercancel", pointerCancel)
    wrapper.removeEventListener("lostpointercapture", pointerCancel)
    wrapper.removeEventListener("pointerout", pointerOut)
    wrapper.removeEventListener("click", click)
    if (stageElement instanceof HTMLElement) {
      htmlStage.style.touchAction = previousTouchAction
      if (addedTabIndex) htmlStage.removeAttribute("tabindex")
    }
  }

  return { dispose, cancelAll, clearHover: hover.clear, activePointerCount: () => state.activePointerCount }
}
