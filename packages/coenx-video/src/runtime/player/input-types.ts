import type { VideoStage } from "../../model/types"
import type { InteractiveEngine, PlayerEvent } from "../../interactive/engine"

export interface InteractionBox {
  x: number
  y: number
  width: number
  height: number
}

export interface PlayerInputOptions {
  wrapper: HTMLElement
  stageElement: Element
  canvas?: HTMLCanvasElement
  stage: VideoStage
  engine: InteractiveEngine
  interactionBoxes: () => Map<string, InteractionBox>
  dispatch: (event: PlayerEvent) => void
  unlockAudio: () => void
  pause: () => void
  isPlaying: () => boolean
  isDestroyed: () => boolean
}

export interface InputMetricsRecorder {
  recordPointerEvent(coalescedSamples?: number): void
  recordMoveDispatch(): void
  recordDispatch(durationMs: number, inputLatencyMs: number): void
  destroy(): void
}

export type RoutedPlayerInputOptions = Omit<PlayerInputOptions, "dispatch"> & {
  dispatch: (event: PlayerEvent, inputTime?: number) => void
  metrics: InputMetricsRecorder
}
