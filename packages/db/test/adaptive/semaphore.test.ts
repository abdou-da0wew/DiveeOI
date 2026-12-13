import { describe, expect, test } from "bun:test"
import { Effect, Option, Ref } from "effect"
import { makeAdaptiveSemaphore } from "../../src/adaptive/semaphore"
import type { AdaptiveResourceService } from "../../src/adaptive/service"
import type { AdaptiveTargets } from "../../src/adaptive/profiles"

const targets = (maxToolConcurrency: number) =>
  ({ maxToolConcurrency }) as unknown as AdaptiveTargets

describe("adaptive semaphore", () => {
  test("resizes an existing semaphore when targets change", async () => {
    let unsubscribed = false
    const program = Effect.gen(function* () {
      const targetRef = yield* Ref.make(targets(2))
      const listeners = new Set<(value: AdaptiveTargets) => Effect.Effect<void>>()
      const adaptive = {
        getCurrentTargets: () => Ref.get(targetRef),
        subscribe: (fn: (value: AdaptiveTargets) => Effect.Effect<void>) =>
          Effect.sync(() => {
            listeners.add(fn)
            return () => {
              listeners.delete(fn)
              unsubscribed = true
            }
          }),
      } as unknown as AdaptiveResourceService

      const semaphore = yield* makeAdaptiveSemaphore(adaptive, (value) => value.maxToolConcurrency)
      yield* semaphore.take(2)
      yield* Ref.set(targetRef, targets(1))
      yield* Effect.forEach([...listeners], (fn) => fn(targets(1)))
      expect(yield* semaphore.takeIfAvailable(1)).toBe(false)

      yield* semaphore.release(2)
      expect(yield* semaphore.takeIfAvailable(1)).toBe(true)

      yield* Ref.set(targetRef, targets(2))
      yield* Effect.forEach([...listeners], (fn) => fn(targets(2)))
      expect(yield* semaphore.takeIfAvailable(1)).toBe(true)
    })
    await Effect.runPromise(Effect.scoped(program))
    expect(unsubscribed).toBe(true)
  })
})
