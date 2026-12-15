import { Effect, Semaphore } from "effect"
import type { AdaptiveResourceService } from "./service"
import type { AdaptiveTargets } from "./profiles"

/** Keep a long-lived semaphore synchronized with adaptive target updates. */
export const makeAdaptiveSemaphore = (
  adaptive: AdaptiveResourceService,
  permits: (targets: AdaptiveTargets) => number,
) =>
  Effect.gen(function* () {
    const initial = yield* adaptive.getCurrentTargets()
    const semaphore = yield* Semaphore.make(permits(initial))
    const unsubscribe = yield* adaptive.subscribe((targets) => semaphore.resize(permits(targets)))
    yield* Effect.addFinalizer(() => Effect.sync(unsubscribe))
    return semaphore
  })
