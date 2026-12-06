import { describe, expect, it } from "bun:test"
import { attachedBookIds, isAttachedBook, scopeRequestedBookIds } from "./book-access"

describe("session-attached book access", () => {
  it("fails closed when the server context has no attached-book list", () => {
    expect(attachedBookIds(undefined)).toEqual([])
    expect(isAttachedBook(undefined, "book-a")).toBe(false)
    expect(scopeRequestedBookIds(undefined, ["book-a"])).toEqual([])
  })

  it("uses only unique, non-empty string IDs from trusted context", () => {
    expect(attachedBookIds(["book-a", "book-a", "", null, 42, "book-b"])).toEqual(["book-a", "book-b"])
    expect(isAttachedBook(["book-a"], "book-a")).toBe(true)
    expect(isAttachedBook(["book-a"], "book-b")).toBe(false)
  })

  it("intersects model-requested IDs with the attached set", () => {
    expect(scopeRequestedBookIds(["book-a", "book-b"], ["book-b", "book-secret", "book-b"])).toEqual(["book-b"])
    expect(scopeRequestedBookIds(["book-a", "book-b"])).toEqual(["book-a", "book-b"])
    expect(scopeRequestedBookIds(["book-a"], ["book-secret"])).toEqual([])
  })
})
