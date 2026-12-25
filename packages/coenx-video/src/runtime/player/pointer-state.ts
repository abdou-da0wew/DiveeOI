import type { StagePoint } from "./coordinates"

export interface PointerSession {
  pointerId: number
  pointerType: string
  targetId: string
  origin: StagePoint
  last: StagePoint
  grabOffset: StagePoint
  dragging: boolean
  captured: boolean
}

export interface PendingMove {
  point: StagePoint
  pointerType: string
  hoverTargetId?: string
  timeStamp: number
}

export class PointerRouterState {
  readonly sessions = new Map<number, PointerSession>()
  readonly targetPointers = new Map<string, number>()
  readonly pending = new Map<number, PendingMove>()
  private frame: number | undefined

  queueMove(
    pointerId: number,
    move: PendingMove,
    process: (pointerId: number, move: PendingMove) => void,
    disposed: boolean,
  ) {
    const replaced = this.pending.has(pointerId)
    this.pending.set(pointerId, move)
    if (this.frame === undefined && !disposed) {
      this.frame = requestAnimationFrame(() => {
        this.frame = undefined
        this.flush(process)
      })
    }
    return replaced
  }

  flush(process: (pointerId: number, move: PendingMove) => void, pointerId?: number) {
    if (pointerId !== undefined) {
      const move = this.pending.get(pointerId)
      if (move) {
        this.pending.delete(pointerId)
        process(pointerId, move)
      }
    } else {
      for (const [id, move] of this.pending) {
        this.pending.delete(id)
        process(id, move)
      }
    }
    if (!this.pending.size && this.frame !== undefined) {
      cancelAnimationFrame(this.frame)
      this.frame = undefined
    }
  }

  removeSession(pointerId: number, release: (pointerId: number) => void) {
    const session = this.sessions.get(pointerId)
    if (!session) return
    this.sessions.delete(pointerId)
    this.targetPointers.delete(session.targetId)
    this.pending.delete(pointerId)
    if (session.captured) release(pointerId)
  }

  cancelAll(cancel: (session: PointerSession) => void, release: (pointerId: number) => void) {
    for (const session of this.sessions.values()) {
      if (session.dragging) cancel(session)
      this.removeSession(session.pointerId, release)
    }
    this.pending.clear()
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.frame = undefined
  }

  get activePointerCount() {
    return this.sessions.size
  }
}
