const PRIVATE_VERIFICATION_KEYS = new Set([
  "verification",
  "verificationrecord",
  "verificationmetadata",
  "privateverification",
  "privateverificationrecord",
  "verificationtrace",
  "verificationtraceref",
  "privateevidence",
])

const MAX_VISITED_VALUES = 500_000

/**
 * A public composition is JSON data, not a container for private execution
 * traces. Scan every nested object so unknown metadata cannot smuggle a
 * verification record through a permissive nested node/scene property.
 */
export function validatePublicCompositionFieldsV2(value: unknown, issues: string[]) {
  const pending: unknown[] = [value]
  const seen = new WeakSet<object>()
  let visited = 0

  while (pending.length > 0) {
    const current = pending.pop()
    if (!current || typeof current !== "object") continue
    if (seen.has(current)) continue
    seen.add(current)
    visited++
    if (visited > MAX_VISITED_VALUES) {
      issues.push("composition exceeds the private-metadata inspection budget")
      return
    }

    if (Array.isArray(current)) {
      for (const item of current) pending.push(item)
      continue
    }

    for (const [key, child] of Object.entries(current)) {
      if (PRIVATE_VERIFICATION_KEYS.has(key.toLowerCase())) {
        issues.push("private verification metadata must live in the private verification store, not composition JSON")
        return
      }
      pending.push(child)
    }
  }
}
