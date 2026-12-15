import { describe, expect, test } from "bun:test"
import { renderSpeechText, speechPlainText } from "./speech-text"

describe('speech-aware Markdown rendering', () => {
  test('keeps prose and inline code but skips fenced code, citations, images and URLs', () => {
    const output = speechPlainText([
      '# Build it',
      'Run `bun install` before starting.',
      '```ts',
      'const secret = "never narrate this"',
      '```',
      'Read [the setup guide](https://example.test/guide). [1] 【turn0search1】',
      '![architecture diagram](https://example.test/diagram.png)',
    ].join('\n'))
    expect(output).toContain('Build it')
    expect(output).toContain('bun install')
    expect(output).toContain('the setup guide')
    expect(output).not.toContain('never narrate')
    expect(output).not.toContain('https://')
    expect(output).not.toContain('turn0search1')
    expect(output).not.toContain('architecture diagram')
  })

  test('turns Markdown tables into spoken header/value pairs', () => {
    const output = speechPlainText('| Model | Status |\n| --- | --- |\n| Vosk | Ready |\n| Supertonic | Local |')
    expect(output).toContain('Model: Vosk')
    expect(output).toContain('Status: Ready')
    expect(output).toContain('Model: Supertonic')
    expect(output).toContain('Status: Local')
  })

  test('supports invisible inline rate and emphasis controls', () => {
    const segments = renderSpeechText('Normal. <!-- voice: rate=0.82 emphasis=strong -->Important point.<!-- /voice --> Final.', { language: 'en', baseSpeed: 1.05 })
    expect(segments).toHaveLength(3)
    expect(segments[0].speed).toBe(1.05)
    expect(segments[1].speed).toBeCloseTo(0.7708)
    expect(segments[1].emphasis).toBe('strong')
    expect(segments[2].text).toContain('Final')
    expect(segments.map((item) => item.text).join(' ')).not.toContain('voice:')
  })

  test('supports character spelling, pronunciation hints and explicit pauses', () => {
    const segments = renderSpeechText('Use [[say-as characters]]API[[/say-as]] with [[pronounce SQLite as "sequel light"]]SQLite[[pause 350ms]] today.', { language: 'en' })
    expect(segments.map((item) => item.text).join(' ')).toContain('A P I')
    expect(segments.map((item) => item.text).join(' ')).toContain('sequel light')
    expect(segments[0].pauseAfterMs).toBe(350)
    expect(segments.map((item) => item.text).join(' ')).not.toContain('say-as')
    expect(segments.map((item) => item.text).join(' ')).not.toContain('pronounce')
  })

  test('does not emit audio for code-only answers', () => {
    expect(renderSpeechText('```rust\nfn main() {}\n```', { language: 'en' })).toEqual([])
  })
})
