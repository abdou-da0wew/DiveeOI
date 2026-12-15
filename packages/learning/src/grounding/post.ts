// packages/learning/src/grounding/post.ts
//
// After-answer verification (plan §9.6). Checks every [chunk_id] citation in the model's final
// reply: the passage exists and was shown to the model within the recent-turns window
// (grounding/turn-state.ts — #9/#15). Retry mode returns one repair prompt; the session loop
// removes the unverified draft before asking again.

import { Effect } from "effect"
import { getRuntime } from "../runtime"
import { withDefaults } from "../settings/defaults"
import { buildRetryPrompt, verify, type Citation, type VerifiedCitation } from "./verifier"
import { clearRetrieved, extractCitedChunkIds, getRetrieved } from "./turn-state"
import { logDiagnostic, withDiagnosticPromise } from "../diagnostics"

type Tree = Record<string, unknown>

export interface VerifyAnswerResult {
  verified: boolean
  note?: string
  retryPrompt?: string
}

const isArabic = (text: string) => {
  const letters = text.match(/\p{L}/gu)?.length ?? 0
  return letters > 0 && (text.match(/[\u0600-\u06FF]/g)?.length ?? 0) / letters > 0.4
}

/** Quoted passages are attributed to the citation that immediately follows them. */
export const extractQuotedSpans = (text: string): string[] => {
  const spans: string[] = []
  const patterns = [
    /"([^"\n]{4,})"/g,
    /“([^”\n]{4,})”/g,
    /«([^»\n]{4,})»/g,
    /「([^」\n]{4,})」/g,
    /'([^'\n]{4,})'/g,
  ]
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const span = match[1]?.trim()
      if (span && !spans.includes(span)) spans.push(span)
      if (spans.length >= 8) return spans
    }
  }
  return spans
}

const unavailableNote = (arabic: boolean, cause?: unknown): VerifyAnswerResult => {
  const detail = cause instanceof Error ? cause.message.slice(0, 180) : undefined
  const base = arabic
    ? "تعذّر التحقق من المراجع لأن مكتبة الكتب أو خدمة التحقق غير متاحة. لم يتم اعتماد الإجابة على أنها موثّقة."
    : "Citations could not be verified because the book library or verifier is unavailable. This answer is not marked as grounded."
  return { verified: false, note: detail ? `${base} (${detail})` : base }
}

const noteForFailures = (failures: VerifiedCitation[], arabic: boolean) => {
  const bad = failures.map((failure) => {
    const reason = !failure.chunkExists
      ? arabic
        ? "غير موجود"
        : "not in the library"
      : !failure.chunkWasRetrievedThisTurn
        ? arabic
          ? "لم يُعرض هذا الدور"
          : "not shown to the model this turn"
        : failure.numericClaimsGrounded === false
          ? arabic
            ? `الرقم ${(failure.ungroundedFigures ?? []).join("، ")} غير موجود في المقتبس`
            : `figure${(failure.ungroundedFigures ?? []).length === 1 ? "" : "s"} ${(failure.ungroundedFigures ?? []).join(", ")} not found in the cited passage`
          : arabic
            ? "الاقتباس لا يطابق النص"
            : "quoted text does not match"
    return `[${failure.citation.chunkId}] (${reason})`
  })
  return arabic
    ? `⚠ تعذّر التحقق من ${bad.length} مرجع: ${bad.join("، ")}`
    : `⚠ ${bad.length} citation${bad.length === 1 ? "" : "s"} could not be verified: ${bad.join(", ")}`
}

const verifyAnswerImpl = async (input: {
  sessionId: string
  answer: string
  settings?: Tree
  /** Allow a single repair pass. The caller must pass false after the retry. */
  allowRetry?: boolean
}): Promise<VerifyAnswerResult> => {
  const grounding = (withDefaults(input.settings).grounding ?? {}) as Tree
  const mode = (grounding.verify as string) ?? "flag"
  if (mode === "off") {
    clearRetrieved(input.sessionId)
    return { verified: true }
  }
  const ar = isArabic(input.answer)
  const runtime = getRuntime()
  const db = runtime?.booksStore.available ? runtime.booksStore.db : null
  if (!db) {
    logDiagnostic(
      "grounding",
      "verification.unavailable",
      { sessionId: input.sessionId, reason: "books database unavailable" },
      "warn",
    )
    return unavailableNote(ar)
  }
  const cited = extractCitedChunkIds(input.answer)
  logDiagnostic(
    "grounding",
    "citations.extracted",
    { sessionId: input.sessionId, citationCount: cited.length, answerLength: input.answer.length },
    "trace",
  )
  if (cited.length === 0) {
    const note = grounding.requireCitations !== false && input.answer.trim().length > 240
      ? ar
        ? "⚠ لا تحتوي هذه الإجابة على مراجع من الكتاب، لذا لم يمكن التحقق منها."
        : "⚠ This answer cites no passages from the book, so it could not be verified."
      : undefined
    // No end-of-turn clear here: the recent-turns window must survive so later turns can
    // still cite passages shown in previous turns (#9/#15). Bounded by the window + TTL.
    return { verified: note === undefined, note }
  }

  let rows: Array<{ id: string; text: string }>
  try {
    const marks = cited.map(() => "?").join(",")
    rows = await db.all<{ id: string; text: string }>(`SELECT id, text FROM chunks WHERE id IN (${marks})`, ...cited)
  } catch (error) {
    logDiagnostic(
      "grounding",
      "verification.database_failed",
      { sessionId: input.sessionId, citationCount: cited.length, error: String(error).slice(0, 240) },
      "error",
    )
    return unavailableNote(ar, error)
  }
  const chunksByText = new Map(rows.map((row) => [row.id, row.text]))
  const segments = new Map<string, string>()
  let previousEnd = 0
  for (const match of input.answer.matchAll(/\[([a-zA-Z0-9_-]+)\]/g)) {
    const chunkId = match[1]!
    const start = match.index ?? 0
    if (!segments.has(chunkId)) segments.set(chunkId, input.answer.slice(previousEnd, start))
    previousEnd = start + match[0].length
  }
  const citations: Citation[] = cited.map((chunkId) => ({
    chunkId,
    quotedSpans: extractQuotedSpans(segments.get(chunkId) ?? ""),
  }))
  let verification: { results: VerifiedCitation[]; allVerified: boolean }
  try {
    verification = await Effect.runPromise(
      verify({ citations, retrievedChunkIds: getRetrieved(input.sessionId), chunksByText, mode: "flag", answerText: input.answer }),
    )
  } catch (error) {
    logDiagnostic(
      "grounding",
      "verification.failed",
      { sessionId: input.sessionId, citationCount: cited.length, error: String(error).slice(0, 240) },
      "error",
    )
    return unavailableNote(ar, error)
  }
  const { results, allVerified } = verification
  const failures = results.filter((result) => !result.verified)
  logDiagnostic(
    "grounding",
    "citations.verified",
    {
      sessionId: input.sessionId,
      citationCount: cited.length,
      failureCount: failures.length,
      verified: allVerified,
      mode,
    },
    allVerified ? "info" : "warn",
  )
  if (allVerified) {
    // Keep the recent-turns window: later turns may cite these passages (#9/#15).
    return { verified: true }
  }

  if (mode === "retry" && input.allowRetry !== false) {
    return { verified: false, retryPrompt: buildRetryPrompt(failures) }
  }
  return { verified: false, note: noteForFailures(failures, ar) }
}

export const verifyAnswer = (input: Parameters<typeof verifyAnswerImpl>[0]): Promise<VerifyAnswerResult> =>
  withDiagnosticPromise(
    "grounding",
    "verify-answer",
    { sessionId: input.sessionId, answerText: input.answer, allowRetry: input.allowRetry !== false },
    () => verifyAnswerImpl(input),
  )

/** Compatibility helper for callers that only need the final warning note. */
export const verifyAnswerNote = async (input: {
  sessionId: string
  answer: string
  settings?: Tree
}): Promise<string | null> => {
  const result = await verifyAnswer({ ...input, allowRetry: false })
  return result.note ?? null
}
