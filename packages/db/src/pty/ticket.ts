export * as PtyTicket from "./ticket"

import { WorkspaceV2 } from "../workspace"
import { PositiveInt } from "../schema"
import { PtyID } from "./schema"
import { Context, Duration, Effect, Layer, Schema } from "effect"
import { LayerNode } from "../effect/layer-node"
import { sharedAdaptive } from "../adaptive/shared"
import { node as AdaptiveResourceNode } from "../adaptive/service"

const DEFAULT_TTL = Duration.seconds(60)
const CAPACITY = 10_000

export const ConnectToken = Schema.Struct({
  ticket: Schema.String,
  expires_in: PositiveInt,
})

export type Scope = {
  readonly ptyID: PtyID
  readonly directory?: string
  readonly workspaceID?: WorkspaceV2.ID
}

export interface Interface {
  issue(input: Scope): Effect.Effect<typeof ConnectToken.Type>
  consume(input: Scope & { readonly ticket: string }): Effect.Effect<boolean>
  configure(ttl: Duration.Input, capacity: number): Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/PtyTicket") {}

function matches(record: Scope, input: Scope) {
  return (
    record.ptyID === input.ptyID && record.directory === input.directory && record.workspaceID === input.workspaceID
  )
}

/**
 * A small in-memory ticket store with per-ticket expiry. Unlike a fixed Cache,
 * it can resize capacity for an already-running server without discarding all
 * active websocket tickets on every adaptive profile update.
 */
export const make = (ttl: Duration.Input = DEFAULT_TTL, capacity: number = CAPACITY) =>
  Effect.sync(() => {
    type Entry = { scope: Scope; expiresAt: number }
    const entries = new Map<string, Entry>()
    let ttlMs = Math.max(1, Duration.toMillis(Duration.fromInputUnsafe(ttl)))
    let maxEntries = Math.max(1, Math.floor(capacity))

    const prune = (now: number) => {
      for (const [ticket, entry] of entries) {
        if (entry.expiresAt <= now) entries.delete(ticket)
      }
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value as string | undefined
        if (!oldest) break
        entries.delete(oldest)
      }
    }

    return Service.of({
      issue: (input) =>
        Effect.sync(() => {
          const now = Date.now()
          prune(now)
          while (entries.size >= maxEntries) {
            const oldest = entries.keys().next().value as string | undefined
            if (!oldest) break
            entries.delete(oldest)
          }
          const ticket = crypto.randomUUID()
          entries.set(ticket, { scope: input, expiresAt: now + ttlMs })
          return {
            ticket,
            expires_in: Math.max(1, Math.ceil(ttlMs / 1000)),
          }
        }),
      consume: (input) =>
        Effect.sync(() => {
          const now = Date.now()
          const entry = entries.get(input.ticket)
          if (!entry) return false
          if (entry.expiresAt <= now) {
            entries.delete(input.ticket)
            return false
          }
          if (!matches(entry.scope, input)) return false
          entries.delete(input.ticket)
          return true
        }),
      configure: (nextTtl, nextCapacity) =>
        Effect.sync(() => {
          ttlMs = Math.max(1, Duration.toMillis(Duration.fromInputUnsafe(nextTtl)))
          maxEntries = Math.max(1, Math.floor(nextCapacity))
          prune(Date.now())
        }),
    })
  })

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const adaptive = yield* sharedAdaptive
    const targets = yield* adaptive.getCurrentTargets()
    const service = yield* make(Duration.millis(targets.ptyTicketTTLMs), targets.ptyTicketCapacity)
    const unsubscribe = yield* adaptive.subscribe((next) =>
      service.configure(Duration.millis(next.ptyTicketTTLMs), next.ptyTicketCapacity),
    )
    yield* Effect.addFinalizer(() => Effect.sync(unsubscribe))
    return service
  }),
)

export const defaultLayer = layer
export const node = LayerNode.make(layer, [AdaptiveResourceNode])
