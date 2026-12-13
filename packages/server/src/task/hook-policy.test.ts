import { describe, expect, test } from "bun:test"
import { isTaskTimeoutFailure, matchingOutputHookIndices } from "./hook-policy"

describe("task event hook matching", () => {
  test("fires every output hook whose own pattern matches", () => {
    const hooks = [
      { trigger: "on_output_match", pattern: "passed" },
      { trigger: "on_output_match", pattern: "fatal" },
      { trigger: "on_complete" },
      { trigger: "on_output_match", pattern: "  tests  " },
      { trigger: "on_output_match", pattern: "" },
    ]
    expect(matchingOutputHookIndices(hooks, "All Tests PASSED")).toEqual([0, 3])
  })

  test("does not execute output hooks with missing patterns or another trigger", () => {
    expect(
      matchingOutputHookIndices(
        [
          { trigger: "on_output_match" },
          { trigger: "on_timeout", pattern: "timed out" },
        ],
        "timed out",
      ),
    ).toEqual([])
  })

  test("detects common timeout failure messages", () => {
    for (const message of [
      "request timed out after 15s",
      "Deadline exceeded",
      "operation aborted",
      "TimeoutError: timed out",
    ]) expect(isTaskTimeoutFailure(message)).toBe(true)
    expect(isTaskTimeoutFailure("permission denied")).toBe(false)
  })
})
