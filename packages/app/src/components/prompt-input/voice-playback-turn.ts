export interface VoicePlaybackTurnGuard {
  adopt(turnID: string | null): void
  cancel(): string | null
  acceptsAudio(turnID?: string): boolean
  acceptsControl(turnID?: string): boolean
  finish(turnID?: string): boolean
  current(): string | null
  clear(): void
}

export function createVoicePlaybackTurnGuard(): VoicePlaybackTurnGuard {
  let activeTurnID: string | null = null
  let cancelledTurnID: string | null = null

  return {
    adopt(turnID) {
      activeTurnID = turnID
      cancelledTurnID = null
    },
    cancel() {
      if (!activeTurnID) return null
      cancelledTurnID = activeTurnID
      return activeTurnID
    },
    acceptsAudio(turnID) {
      if (turnID && turnID !== activeTurnID) return false
      if (turnID && turnID === cancelledTurnID) return false
      return true
    },
    acceptsControl(turnID) {
      return !turnID || turnID === activeTurnID
    },
    finish(turnID) {
      if (turnID && turnID !== activeTurnID) return false
      activeTurnID = null
      cancelledTurnID = null
      return true
    },
    current() {
      return activeTurnID
    },
    clear() {
      activeTurnID = null
      cancelledTurnID = null
    },
  }
}
