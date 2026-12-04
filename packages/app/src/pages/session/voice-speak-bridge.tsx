// packages/app/src/pages/session/voice-speak-bridge.tsx
//
// Live voice bridge for agent responses. Watches the active session's
// assistant messages and, when settings.voice.autoSpeak() is on, queues
// complete sentences to the voice gateway TTS as they stream in (supertonic-3
// chunked synth through the same tts-audio pipeline the mic pill plays).
// Also registers the per-part "Hear" action used by the timeline text parts,
// so both features share the one voice connection owned by the prompt input.

import { createEffect, onCleanup } from "solid-js"
import { useParams } from "@solidjs/router"
import { useSync } from "@/context/sync"
import { useSettings } from "@/context/settings"
import { getActiveVoiceClient } from "@/components/prompt-input/voice"
import { setAssistantSpeakHandler } from "@diveeoi/ui/message-part"

type PartLike = { type?: string; id?: string; text?: string }
type MessageLike = { id: string; role?: string; time?: { completed?: number } }

const detectLang = (text: string): "en" | "ar" => {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length
  const letters = (text.match(/\S/g) ?? []).length || 1
  return arabic / letters > 0.25 ? "ar" : "en"
}

const sentenceEnd = /(?:[.!?…]+|؟)(\s+|$)/

export function VoiceSpeakBridge() {
  const params = useParams()
  const sync = useSync()
  const settings = useSettings()

  // Chars already queued per text part, so effect re-runs never double-speak.
  const spoken = new Map<string, number>()
  let initialized = false

  onCleanup(() => setAssistantSpeakHandler(null))

  // Hear action: text parts call this with the message text; the language is
  // picked from the script mix so Arabic and English responses both sound right.
  createEffect(() => {
    const client = getActiveVoiceClient()
    setAssistantSpeakHandler(client ? (text: string) => client.speak(text, detectLang(text)) : null)
  })

  createEffect(() => {
    const sessionID = params.id
    if (!sessionID) return
    const messages = (sync().data.message[sessionID] ?? []) as MessageLike[]
    if (!initialized) {
      // History already on screen must not be spoken: mark everything as done.
      for (const message of messages) {
        if (message.role !== "assistant") continue
        for (const part of (sync().data.part[message.id] ?? []) as PartLike[]) {
          if (part?.type === "text" && part.id) spoken.set(part.id, (part.text ?? "").length)
        }
      }
      initialized = true
      return
    }
    const client = getActiveVoiceClient()
    if (!client || !settings.voice.autoSpeak()) return
    for (const message of messages) {
      if (message.role !== "assistant") continue
      const done = typeof message.time?.completed === "number"
      for (const part of (sync().data.part[message.id] ?? []) as PartLike[]) {
        if (part?.type !== "text" || !part.id) continue
        const text = part.text ?? ""
        const start = spoken.get(part.id) ?? 0
        if (start >= text.length) continue
        const remaining = text.slice(start)
        let consumed = 0
        let match = remaining.slice(consumed).match(sentenceEnd)
        while (match) {
          const sentence = remaining.slice(consumed, consumed + (match.index ?? 0) + match[0].length)
          if (sentence.trim().length > 1) client.speak(sentence.trim(), detectLang(sentence))
          consumed += (match.index ?? 0) + match[0].length
          match = remaining.slice(consumed).match(sentenceEnd)
        }
        if (done && remaining.slice(consumed).trim().length > 1) {
          // Turn complete: flush the tail after the last sentence boundary.
          const tail = remaining.slice(consumed).trim()
          client.speak(tail, detectLang(tail))
          consumed = remaining.length
        }
        if (consumed > 0) spoken.set(part.id, start + consumed)
      }
    }
  })

  return null
}
