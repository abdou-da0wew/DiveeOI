export interface VoiceBargeInGateOptions {
  minimumSpeechFrames?: number
}

export interface VoiceBargeInGate {
  observe(peak: number, threshold: number, speaking: boolean): boolean
  reset(): void
}

/**
 * Detects a deliberate speech onset while voice output is playing.
 * Two consecutive speech frames suppress most transient clicks/noise while
 * keeping interruption latency below one typical STT frame pair.
 */
export function createVoiceBargeInGate(options: VoiceBargeInGateOptions = {}): VoiceBargeInGate {
  const minimumFrames = Math.max(1, Math.min(8, Math.floor(options.minimumSpeechFrames ?? 2)))
  let consecutiveSpeechFrames = 0
  let triggered = false

  return {
    observe(peak, threshold, speaking) {
      if (!speaking) {
        consecutiveSpeechFrames = 0
        return false
      }

      if (!Number.isFinite(peak) || !Number.isFinite(threshold) || peak <= threshold) {
        consecutiveSpeechFrames = 0
        return false
      }

      consecutiveSpeechFrames += 1
      if (triggered || consecutiveSpeechFrames < minimumFrames) return false
      triggered = true
      return true
    },
    reset() {
      consecutiveSpeechFrames = 0
      triggered = false
    },
  }
}
