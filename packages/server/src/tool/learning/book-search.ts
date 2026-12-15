// packages/server/src/tool/learning/book-search.ts
//
// book_search tool — hybrid retrieval (BM25 + dense) scoped to the session's books.
// Allowed in targeted sessions (plan §9.3).

import { recordRetrieved } from "@diveeoi/learning/grounding/turn-state"
import { Effect, Schema } from "effect"
import * as Tool from "../tool"
import { TargetedLearning } from "@diveeoi/learning"
import { retrieve } from "@diveeoi/learning/retrieve/hybrid"
import { prepareQueryEncoder } from "@diveeoi/learning/embed/query-encoder"
import { nativeEngineStatus } from "@diveeoi/learning/retrieve/native-engine"
import { getUserSettings } from "@diveeoi/learning/runtime"
import { withDefaults } from "@diveeoi/learning/settings/defaults"
import { resolveBookSearchEnginePolicy } from "./book-search-policy"
import DESCRIPTION from "./book-search.txt"
import { scopeRequestedBookIds } from "./book-access"

export const Parameters = Schema.Struct({
  query: Schema.String.annotate({ description: "The search query — what to look for in the book(s)" }),
  bookIds: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Specific book IDs to search. If omitted, searches all attached books.",
  }),
})

export const BookSearchTool = Tool.define(
  "book_search",
  Effect.gen(function* () {
    const tl = yield* TargetedLearning
    return {
      description: DESCRIPTION,
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        Effect.gen(function* () {
          const store = tl.booksStore
          if (!store.available || !store.db) {
            return {
              title: "Book search unavailable",
              metadata: {} as Record<string, unknown>,
              output: "The book library is currently unavailable.",
            }
          }

          // Explicit model-selected IDs may narrow the trusted session list,
          // but must never expand it.
          const bookIds = scopeRequestedBookIds(ctx.extra?.bookIds, params.bookIds)
          if (bookIds.length === 0) {
            return {
              title: "No books attached",
              metadata: {} as Record<string, unknown>,
              output: "No books are attached to this session. Use @book: to attach one.",
            }
          }

          const userSettings = getUserSettings()
          const settings = withDefaults(userSettings)
          const retrieval = settings.retrieval as Record<string, unknown>
          const gateSettings = settings.gate as Record<string, unknown>
          const language: "en" | "ar" = /[\u0600-\u06FF]/.test(params.query) ? "ar" : "en"
          const refusalMessages = (gateSettings.refusalMessages ?? {}) as Record<string, string>
          const native = nativeEngineStatus()
          const enginePolicy = resolveBookSearchEnginePolicy(settings, native)

          // Native retrieval embeds the short query inside the Rust sidecar,
          // using the selected promoted student. When native is unavailable,
          // prepareQueryEncoder chooses the configured student or BGE-M3
          // teacher. This deliberately matches prepareTargetedTurn.
          const encoder = enginePolicy.useNative
            ? undefined
            : yield* Effect.promise(() => prepareQueryEncoder(userSettings))
          const queryVec = enginePolicy.useNative
            ? null
            : encoder?.ready
              ? yield* Effect.promise(() => encoder.embed(params.query))
              : null

          const result = yield* retrieve(
            store.db,
            {
              bookIds,
              query: params.query,
              bm25TopK: Number(retrieval.bm25TopK ?? 30),
              denseTopK: Number(retrieval.denseTopK ?? 30),
              rrfK: Number(retrieval.rrfK ?? 60),
              weightBm25: Number(retrieval.weightBm25 ?? 1),
              weightDense: Number(retrieval.weightDense ?? 1),
              autoWeightByLanguage: retrieval.autoWeightByLanguage !== false,
              finalTopK: Number(retrieval.finalTopK ?? 8),
              parentExpansion: retrieval.parentExpansion !== false,
              parentContextMaxTokens: Number(retrieval.parentContextMaxTokens ?? 2500),
              queryRewrite:
                retrieval.queryRewrite === "off" || retrieval.queryRewrite === "llm"
                  ? retrieval.queryRewrite
                  : "heuristic",
              rewriteTurns: Number(retrieval.rewriteTurns ?? 2),
              recentUserTurns: [],
              engine: enginePolicy.engine,
              gate: {
                enabled: gateSettings.enabled !== false,
                minDenseScore: Number(encoder?.gate?.minDenseScore ?? gateSettings.minDenseScore ?? 0.7),
                minFusedScore: Number(encoder?.gate?.minFusedScore ?? gateSettings.minFusedScore ?? 0.03),
                allowSmallTalk: gateSettings.allowSmallTalk !== false,
                language,
                libraryAvailable: true,
                refusalMessages: {
                  en: refusalMessages.en ?? "This isn't covered in the selected book(s).",
                  ar: refusalMessages.ar ?? "هذا الموضوع غير موجود في الكتاب أو الكتب المحددة.",
                },
              },
            },
            queryVec,
          )

          if (result.candidates.length === 0) {
            return {
              title: "No results",
              metadata: { gateDecision: result.gateDecision },
              output:
                result.gateDecision === "refused"
                  ? (language === "ar"
                    ? refusalMessages.ar ?? "هذا الموضوع غير موجود في الكتاب أو الكتب المحددة."
                    : refusalMessages.en ?? "This topic is not covered in the attached book(s).")
                  : "No matching passages found.",
            }
          }

          recordRetrieved(
            ctx.sessionID,
            result.candidates.map((c) => c.chunkId),
          )
          const lines = result.candidates.map(
            (c) =>
              `[${c.chunkId}] (p. ${c.page ?? "?"}, section ${c.sectionId})\n${c.text}\n${c.parent ? `\nParent section:\n${c.parent.text}` : ""}`,
          )
          return {
            title: `Found ${result.candidates.length} passages`,
            metadata: {
              gateDecision: result.gateDecision,
              candidateCount: result.candidates.length,
              totalContextTokens: result.totalContextTokens,
              queryEncoder: encoder?.encoder ?? (enginePolicy.useNative ? "native" : "none"),
              queryEncoderReady: enginePolicy.useNative || encoder?.ready === true,
            },
            output: lines.join("\n\n---\n\n"),
          }
        }),
    }
  }),
)
