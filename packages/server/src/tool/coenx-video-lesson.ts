export interface LessonSourceInput {
  bookId?: string
  chunkId?: string
  attachedBookIds: readonly string[]
  retrievedChunkIds: ReadonlySet<string>
  chunkBookId?: string
}

/** Return a user/model-facing reason when lesson provenance is not trustworthy. */
export function lessonSourceProblem(input: LessonSourceInput): string | null {
  if (!input.bookId || !input.chunkId) {
    return "A grounded lesson requires both bookId and chunkId from an attached book passage."
  }
  if (!input.attachedBookIds.includes(input.bookId)) {
    return "The lesson source book is not attached to this session. Attach it with @book: and retry."
  }
  if (!input.retrievedChunkIds.has(input.chunkId)) {
    return "The lesson source passage was not retrieved or read in this turn. Search or read the attached book passage first."
  }
  if (!input.chunkBookId || input.chunkBookId !== input.bookId) {
    return "The lesson source passage does not belong to the selected book."
  }
  return null
}
