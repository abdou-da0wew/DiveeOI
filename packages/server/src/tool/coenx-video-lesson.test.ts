import { describe, expect, test } from "bun:test"
import { lessonSourceProblem } from "./coenx-video-lesson"

describe("Coenx lesson source provenance", () => {
  const base = {
    bookId: "book-1",
    chunkId: "chunk-1",
    attachedBookIds: ["book-1"],
    retrievedChunkIds: new Set(["chunk-1"]),
    chunkBookId: "book-1",
  }

  test("accepts a retrieved passage from an attached book", () => {
    expect(lessonSourceProblem(base)).toBeNull()
  })

  test("requires both source IDs", () => {
    expect(lessonSourceProblem({ ...base, chunkId: undefined })).toContain("requires both")
  })

  test("rejects books not attached to the session", () => {
    expect(lessonSourceProblem({ ...base, attachedBookIds: [] })).toContain("not attached")
  })

  test("rejects passages not retrieved or read this turn", () => {
    expect(lessonSourceProblem({ ...base, retrievedChunkIds: new Set() })).toContain("not retrieved")
  })

  test("rejects a chunk that belongs to a different book", () => {
    expect(lessonSourceProblem({ ...base, chunkBookId: "book-2" })).toContain("does not belong")
  })
})
