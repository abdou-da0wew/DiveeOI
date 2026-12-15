export interface TaskHookMatchInput {
  trigger: string
  pattern?: string
}

/** Return each matching output hook once, preserving its original hook index. */
export function matchingOutputHookIndices(
  hooks: readonly TaskHookMatchInput[],
  output: string,
): number[] {
  const normalizedOutput = output.toLocaleLowerCase()
  const matches: number[] = []
  for (const [index, hook] of hooks.entries()) {
    if (hook.trigger !== "on_output_match" || typeof hook.pattern !== "string") continue
    const pattern = hook.pattern.trim().toLocaleLowerCase()
    if (pattern.length > 0 && normalizedOutput.includes(pattern)) matches.push(index)
  }
  return matches
}

export function isTaskTimeoutFailure(message: string): boolean {
  return /\b(timeout|timed out|deadline exceeded|aborted)\b/i.test(message)
}
