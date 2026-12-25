import type { RoutedPlayerInputOptions } from "./input-types"
import { isButtonActivationTarget, isEditableTarget, isSemanticTarget } from "./input-target"

interface PointerLifecycle {
  cancelAll(): void
  clearHover(): void
}

const ACTIVATION_KEYS = new Set(["Enter", " "])

export function bindKeyboardRouter(options: RoutedPlayerInputOptions, pointers: PointerLifecycle) {
  const { wrapper } = options
  let focusedNodeId: string | undefined
  let disposed = false

  function clearFocus() {
    if (!focusedNodeId) return
    options.dispatch({ type: "blur", targetId: focusedNodeId })
    focusedNodeId = undefined
  }

  function focusIn(event: FocusEvent) {
    if (!(event.target instanceof Element)) {
      clearFocus()
      return
    }
    const nodeId = event.target.closest("[data-coenx-node]")?.getAttribute("data-coenx-node") ?? undefined
    if (nodeId === focusedNodeId) return
    clearFocus()
    if (!nodeId) return
    focusedNodeId = nodeId
    options.dispatch({ type: "focus", targetId: nodeId })
  }

  function focusOut(event: FocusEvent) {
    if (event.relatedTarget instanceof Node && wrapper.contains(event.relatedTarget)) return
    clearFocus()
  }

  function keyboard(event: KeyboardEvent, phase: "down" | "up") {
    if (
      disposed ||
      options.isDestroyed() ||
      isSemanticTarget(event.target) ||
      !wrapper.contains(document.activeElement) ||
      event.defaultPrevented ||
      isEditableTarget(event.target) ||
      event.isComposing ||
      event.key === "Process" ||
      event.key === "Dead" ||
      event.keyCode === 229 ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.key === "Tab"
    ) {
      return
    }
    if (isButtonActivationTarget(event.target) && ACTIVATION_KEYS.has(event.key)) return
    options.dispatch({ type: "key", key: event.key, phase }, event.timeStamp)
  }

  const keyDown = (event: KeyboardEvent) => keyboard(event, "down")
  const keyUp = (event: KeyboardEvent) => keyboard(event, "up")

  function windowBlur() {
    pointers.cancelAll()
    pointers.clearHover()
    clearFocus()
  }

  function visibility() {
    if (!document.hidden) return
    options.pause()
    windowBlur()
  }

  wrapper.addEventListener("keydown", keyDown, true)
  wrapper.addEventListener("keyup", keyUp, true)
  wrapper.addEventListener("focusin", focusIn)
  wrapper.addEventListener("focusout", focusOut)
  window.addEventListener("blur", windowBlur)
  document.addEventListener("visibilitychange", visibility)

  return {
    dispose() {
      disposed = true
      clearFocus()
      wrapper.removeEventListener("keydown", keyDown, true)
      wrapper.removeEventListener("keyup", keyUp, true)
      wrapper.removeEventListener("focusin", focusIn)
      wrapper.removeEventListener("focusout", focusOut)
      window.removeEventListener("blur", windowBlur)
      document.removeEventListener("visibilitychange", visibility)
    },
  }
}
