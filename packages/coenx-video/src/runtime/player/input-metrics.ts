import type { InputMetricsRecorder } from "./input-types"

interface InputMetricsSnapshot {
  pointerEvents: number
  coalescedSamples: number
  dispatchedMoves: number
  dispatches: number
  totalDispatchMs: number
  maxInputLatencyMs: number
  activePointers: number
}

export class PlayerInputMetrics implements InputMetricsRecorder {
  private pointerEvents = 0
  private coalescedSamples = 0
  private dispatchedMoves = 0
  private dispatches = 0
  private totalDispatchMs = 0
  private maxInputLatencyMs = 0
  private frame: number | ReturnType<typeof setTimeout> | undefined
  private frameIsAnimation = false
  private destroyed = false

  constructor(
    private readonly wrapper: HTMLElement,
    private readonly activePointers: () => number,
  ) {}

  recordPointerEvent(coalescedSamples = 0) {
    this.pointerEvents++
    this.coalescedSamples += coalescedSamples
    this.schedule()
  }

  recordMoveDispatch() {
    this.dispatchedMoves++
    this.schedule()
  }

  recordDispatch(durationMs: number, inputLatencyMs: number) {
    this.dispatches++
    this.totalDispatchMs += durationMs
    this.maxInputLatencyMs = Math.max(this.maxInputLatencyMs, inputLatencyMs)
    this.schedule()
  }

  destroy() {
    this.destroyed = true
    if (this.frame === undefined) return
    if (this.frameIsAnimation) cancelAnimationFrame(this.frame as number)
    else clearTimeout(this.frame)
    this.frame = undefined
  }

  private schedule() {
    if (this.frame !== undefined || this.destroyed) return
    if (typeof requestAnimationFrame === "function") {
      this.frameIsAnimation = true
      this.frame = requestAnimationFrame(() => this.flush())
    } else {
      this.frameIsAnimation = false
      this.frame = setTimeout(() => this.flush(), 16)
    }
  }

  private flush() {
    this.frame = undefined
    if (this.destroyed) return
    const detail: InputMetricsSnapshot = {
      pointerEvents: this.pointerEvents,
      coalescedSamples: this.coalescedSamples,
      dispatchedMoves: this.dispatchedMoves,
      dispatches: this.dispatches,
      totalDispatchMs: this.totalDispatchMs,
      maxInputLatencyMs: this.maxInputLatencyMs,
      activePointers: this.activePointers(),
    }
    this.pointerEvents = 0
    this.coalescedSamples = 0
    this.dispatchedMoves = 0
    this.dispatches = 0
    this.totalDispatchMs = 0
    this.maxInputLatencyMs = 0
    this.wrapper.dispatchEvent(new CustomEvent("coenx:input-metrics", { detail }))
  }
}
