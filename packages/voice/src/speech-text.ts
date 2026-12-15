export type SpeechEmphasis = "normal" | "strong" | "soft"

export interface SpeechSegment {
  text: string
  speed: number
  emphasis: SpeechEmphasis
  pauseAfterMs: number
}

export interface SpeechRenderOptions {
  language: "en" | "ar"
  baseSpeed?: number
  maxChars?: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

function parseAttributes(source: string): { speed?: number; emphasis?: SpeechEmphasis } {
  const result: { speed?: number; emphasis?: SpeechEmphasis } = {}
  const rate = source.match(/(?:rate|speed)\s*=\s*([0-9.]+)/i)
  if (rate) {
    const value = Number(rate[1])
    if (Number.isFinite(value)) result.speed = clamp(value, 0.65, 1.5)
  }
  const emphasis = source.match(/emphasis\s*=\s*(strong|soft|normal)/i)
  if (emphasis) result.emphasis = emphasis[1].toLowerCase() as SpeechEmphasis
  return result
}

function expandSayAs(value: string, mode: string): string {
  const text = value.trim()
  switch (mode.toLowerCase()) {
    case "characters":
    case "spell":
      return [...text].filter((character) => !/\s/.test(character)).join(" ")
    case "digits":
      return [...text].filter((character) => /[0-9٠-٩۰-۹]/.test(character)).join(" ")
    case "verbatim":
      return text
    default:
      return text
  }
}

function replacePronunciationHints(input: string): string {
  const directive = /\[\[pronounce\s+(.+?)\s+as\s+["'](.+?)["']\s*\]\]/gi
  let output = input
  const hints = [...input.matchAll(directive)]
  for (const hint of hints) {
    const whole = hint[0]
    const target = hint[1].trim()
    const spoken = hint[2]
    output = output.replace(whole, " ")
    if (target) output = output.replace(new RegExp(escapeRegExp(target), "gi"), spoken)
  }
  return output
}

function stripNonSpeechMarkdown(input: string): string {
  let text = input
  // Fenced code is intended to be read by the eyes and is almost never useful
  // as spoken prose. Inline code is retained because commands and identifiers
  // are often meaningful in an explanation.
  text = text.replace(/^\s{0,3}(```|~~~)[^\n]*\n[\s\S]*?^\s{0,3}\1\s*$/gm, " ")
  // Remove hidden model/tool payload markers, unsafe HTML payload blocks and citations.
  text = text.replace(/<\|[\s\S]*?\|>/g, " ")
  text = text.replace(/\[\[(?:INST|\/INST|SYS|\/SYS)\]\]/gi, " ")
  text = text.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
  text = text.replace(/【[^】]{1,180}】/g, " ")
  text = text.replace(/\[(?:citation|source|ref(?:erence)?)\s*:[^\]]*\]/gi, " ")
  text = text.replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, " ")
  // Images are visual context, not narration. Links retain their human label.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, " ")
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
  text = text.replace(/https?:\/\/\S+/gi, " ")
  text = text.replace(/<!--[\s\S]*?-->/g, " ")
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, " ")
  text = text.replace(/\[\^?\d+\]/g, " ")
  text = text.replace(/^\s*[-*_]{3,}\s*$/gm, " ")
  text = text.replace(/^\s{0,3}#{1,6}\s*/gm, "")
  text = text.replace(/^\s{0,3}>\s?/gm, "")
  text = text.replace(/^\s{0,3}(?:[-*+]\s+|\d+[.)]\s+)/gm, "")
  text = text.replace(/\*\*|__|~~|(?<!\w)[*_](?!\s)|(?<!\s)[*_](?!\w)/g, "")
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, " ")
  return text
}

function isTableDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)
}

function normalizeMarkdownTables(input: string): string {
  const lines = input.split(/\r?\n/)
  const output: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const next = lines[i + 1] ?? ""
    if (line.includes("|") && isTableDivider(next)) {
      const cells = (value: string) => value.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim())
      const headers = cells(line)
      i += 1
      for (i += 1; i < lines.length && lines[i].includes("|"); i++) {
        const values = cells(lines[i])
        const spoken = values.map((value, index) => {
          const header = headers[index]
          return header ? `${header}: ${value}` : value
        }).filter(Boolean)
        if (spoken.length) output.push(spoken.join(". ") + ".")
      }
      i -= 1
      continue
    }
    output.push(line)
  }
  return output.join("\n")
}

function parseInlineControls(input: string, baseSpeed: number): SpeechSegment[] {
  const prepared = replacePronunciationHints(input)
  const tokens: Array<{ text: string; speed: number; emphasis: SpeechEmphasis; pauseAfterMs: number }> = []
  const append = (text: string, speed: number, emphasis: SpeechEmphasis) => {
    if (!text) return
    tokens.push({ text, speed, emphasis, pauseAfterMs: 0 })
  }

  // HTML comments are deliberately invisible in rendered Markdown, so they
  // can carry speech-only style without polluting the user's visible answer.
  const controlPattern = /<!--[\s]*voice\s*:\s*([^>]+)-->([\s\S]*?)<!--[\s]*\/voice\s*-->/gi
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = controlPattern.exec(prepared)) !== null) {
    append(prepared.slice(cursor, match.index), baseSpeed, "normal")
    const attributes = parseAttributes(match[1])
    const emphasis = attributes.emphasis ?? "normal"
    const emphasisFactor = emphasis === "strong" ? 0.94 : emphasis === "soft" ? 1.04 : 1
    append(match[2], clamp((attributes.speed ?? baseSpeed) * emphasisFactor, 0.65, 1.5), emphasis)
    cursor = match.index + match[0].length
  }
  append(prepared.slice(cursor), baseSpeed, "normal")

  const output: SpeechSegment[] = []
  const emitText = (raw: string, token: (typeof tokens)[number], pauseAfterMs = 0) => {
    const clean = stripNonSpeechMarkdown(raw).replace(/\s+/g, " ").trim()
    if (!clean) return
    const maxChars = 480
    for (let offset = 0; offset < clean.length; offset += maxChars) {
      const part = clean.slice(offset, offset + maxChars).trim()
      if (part) output.push({ text: part, speed: token.speed, emphasis: token.emphasis, pauseAfterMs: 0 })
    }
    if (pauseAfterMs > 0 && output.length) {
      const previous = output[output.length - 1]
      previous.pauseAfterMs = Math.max(previous.pauseAfterMs, pauseAfterMs)
    }
  }

  for (const token of tokens) {
    const withSayAs = token.text.replace(/\[\[say-as\s+([a-z-]+)\s*\]\]([\s\S]*?)\[\[\/say-as\]\]/gi, (_whole, mode: string, value: string) => expandSayAs(value, mode))
    const parts = withSayAs.split(/(\[\[pause\s*(?:=\s*)?\d{1,4}\s*ms\s*\]\])/gi)
    let pendingPause = 0
    for (const part of parts) {
      const pause = part.match(/^\[\[pause\s*(?:=\s*)?(\d{1,4})\s*ms\s*\]\]$/i)
      if (pause) {
        pendingPause = Math.max(pendingPause, clamp(Number(pause[1]), 0, 1500))
        if (output.length) {
          const previous = output[output.length - 1]
          previous.pauseAfterMs = Math.max(previous.pauseAfterMs, pendingPause)
          pendingPause = 0
        }
        continue
      }
      emitText(part, token, pendingPause)
      pendingPause = 0
    }
  }
  return output
}

export function renderSpeechText(input: string, options: SpeechRenderOptions): SpeechSegment[] {
  const baseSpeed = clamp(options.baseSpeed ?? 1.05, 0.5, 2)
  const normalized = normalizeMarkdownTables(input)
  return parseInlineControls(normalized, baseSpeed).filter((segment) => segment.text.length > 0)
}

export function speechPlainText(input: string, language: "en" | "ar" = "en"): string {
  return renderSpeechText(input, { language }).map((segment) => segment.text).join(" ").replace(/\s+/g, " ").trim()
}
