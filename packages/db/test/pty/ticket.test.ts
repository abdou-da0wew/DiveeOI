import { describe, expect } from "bun:test"
import { Duration, Effect, Layer } from "effect"
import { PtyID } from "@diveeoi/db/pty/schema"
import { PtyTicket } from "@diveeoi/db/pty/ticket"
import { WorkspaceV2 } from "@diveeoi/db/workspace"
import { defaultLayer as AdaptiveResourceDefaultLayer } from "@diveeoi/db/adaptive"
import { testEffect } from "../lib/effect"

const it = testEffect(Layer.provideMerge(PtyTicket.layer, AdaptiveResourceDefaultLayer))
const itExpiring = testEffect(Layer.effect(PtyTicket.Service, PtyTicket.make(5)))
const itConfigurable = testEffect(Layer.effect(PtyTicket.Service, PtyTicket.make(Duration.seconds(60), 3)))

describe("PTY websocket tickets", () => {
  it.live("consumes tickets once", () =>
    Effect.gen(function* () {
      const tickets = yield* PtyTicket.Service
      const scope = { ptyID: PtyID.ascending(), directory: "/tmp/a" }
      const issued = yield* tickets.issue(scope)

      expect(yield* tickets.consume({ ...scope, ticket: issued.ticket })).toBe(true)
      expect(yield* tickets.consume({ ...scope, ticket: issued.ticket })).toBe(false)
    }),
  )

  it.live("rejects tickets scoped to a different request", () =>
    Effect.gen(function* () {
      const tickets = yield* PtyTicket.Service
      const ptyID = PtyID.ascending()
      const issued = yield* tickets.issue({ ptyID, directory: "/tmp/a" })

      expect(yield* tickets.consume({ ptyID, directory: "/tmp/b", ticket: issued.ticket })).toBe(false)
      expect(yield* tickets.consume({ ptyID, directory: "/tmp/a", ticket: issued.ticket })).toBe(true)
    }),
  )

  itExpiring.live("rejects tickets after the TTL elapses", () =>
    Effect.gen(function* () {
      const tickets = yield* PtyTicket.Service
      const ptyID = PtyID.ascending()
      const issued = yield* tickets.issue({ ptyID })

      yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 25)))

      expect(yield* tickets.consume({ ptyID, ticket: issued.ticket })).toBe(false)
    }),
  )

  it.live("rejects tickets scoped to a different workspace", () =>
    Effect.gen(function* () {
      const tickets = yield* PtyTicket.Service
      const ptyID = PtyID.ascending()
      const workspaceID = WorkspaceV2.ID.ascending()
      const issued = yield* tickets.issue({ ptyID, workspaceID })

      expect(yield* tickets.consume({ ptyID, workspaceID: WorkspaceV2.ID.ascending(), ticket: issued.ticket })).toBe(
        false,
      )
      expect(yield* tickets.consume({ ptyID, workspaceID, ticket: issued.ticket })).toBe(true)
    }),
  )


  itConfigurable.live("resizes ticket capacity without discarding the newest valid ticket", () =>
    Effect.gen(function* () {
      const tickets = yield* PtyTicket.Service
      const scope = { ptyID: PtyID.ascending(), directory: "/tmp/adaptive" }
      const first = yield* tickets.issue(scope)
      const second = yield* tickets.issue(scope)
      const third = yield* tickets.issue(scope)

      yield* tickets.configure(Duration.seconds(30), 1)
      expect(yield* tickets.consume({ ...scope, ticket: first.ticket })).toBe(false)
      expect(yield* tickets.consume({ ...scope, ticket: second.ticket })).toBe(false)
      expect(yield* tickets.consume({ ...scope, ticket: third.ticket })).toBe(true)

      yield* tickets.configure(Duration.seconds(30), 2)
      const nextA = yield* tickets.issue(scope)
      const nextB = yield* tickets.issue(scope)
      expect(yield* tickets.consume({ ...scope, ticket: nextA.ticket })).toBe(true)
      expect(yield* tickets.consume({ ...scope, ticket: nextB.ticket })).toBe(true)
    }),
  )
})
