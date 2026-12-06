/**
 * Session-scoped book access derived only from server-populated tool context.
 * Model-supplied book IDs must never expand this allow-list.
 */
export function attachedBookIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === "string" && item.length > 0))]
}

export function isAttachedBook(value: unknown, bookId: string): boolean {
  return attachedBookIds(value).includes(bookId)
}

export function scopeRequestedBookIds(value: unknown, requested?: readonly string[]): string[] {
  const attached = new Set(attachedBookIds(value))
  if (!requested) return [...attached]
  return [...new Set(requested.filter((bookId) => attached.has(bookId)))]
}
