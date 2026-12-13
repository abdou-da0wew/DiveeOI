import { describe, expect } from "bun:test"
import { Effect, Layer, Option } from "effect"
import { Database } from "@diveeoi/db/database/database"
import { UserService } from "@diveeoi/db/auth-user/user"
import { testEffect } from "../lib/effect"

// Use the unpatched fresh database layer: auth tables must be present in
// schema.gen.ts because fresh installs mark the migration journal complete.
const dbLayer = Database.layerFromPath(":memory:") as Layer.Layer<Database.Service>

const testLayer = UserService.layer.pipe(
  Layer.provide(dbLayer),
)

const it = testEffect(testLayer)

describe("UserService extended", () => {
  it.effect("create stores user with default fields", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("secret123")
      const user = yield* svc.create("alice@test.com", hash)

      expect(user.email).toBe("alice@test.com")
      expect(user.username).toBe("")
      expect(user.role).toBe("user")
      expect(user.verified).toBe(0)
      expect(user.message_count).toBe(0)
      expect(user.id).toBeTruthy()
      expect(typeof user.created_at).toBe("number")
      expect(typeof user.updated_at).toBe("number")
    }),
  )

  it.effect("create with custom username and role", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("secret")
      const user = yield* svc.create("bob@test.com", hash, "admin", "bob-dev")

      expect(user.email).toBe("bob@test.com")
      expect(user.username).toBe("bob-dev")
      expect(user.role).toBe("admin")
    }),
  )

  it.effect("atomically gives admin to only one concurrent first-account claim", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("first-account-password")
      const [first, second] = yield* Effect.all(
        [
          svc.createFirstAdmin("first@test.com", hash),
          svc.createFirstAdmin("second@test.com", hash),
        ],
        { concurrency: "unbounded" },
      )

      expect([first, second].filter(Option.isSome)).toHaveLength(1)
      expect(yield* svc.countByRole("admin")).toBe(1)
    }),
  )

  it.effect("findByEmail returns user for existing email", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      yield* svc.create("findme@test.com", hash)

      const found = yield* svc.findByEmail("findme@test.com")
      expect(Option.isSome(found)).toBe(true)
      if (Option.isSome(found)) {
        expect(found.value.email).toBe("findme@test.com")
      }
    }),
  )

  it.effect("findByEmail returns none for unknown email", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const found = yield* svc.findByEmail("nobody@test.com")
      expect(Option.isNone(found)).toBe(true)
    }),
  )

  it.effect("findById returns user for existing id", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const created = yield* svc.create("byid@test.com", hash)

      const found = yield* svc.findById(created.id)
      expect(Option.isSome(found)).toBe(true)
      if (Option.isSome(found)) {
        expect(found.value.id).toBe(created.id)
      }
    }),
  )

  it.effect("verifyEmail sets verified to 1", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("verify@test.com", hash)

      expect(user.verified).toBe(0)

      yield* svc.verifyEmail(user.id)

      const found = yield* svc.findById(user.id)
      expect(Option.isSome(found)).toBe(true)
      if (Option.isSome(found)) {
        expect(found.value.verified).toBe(1)
      }
    }),
  )

  it.effect("updateProfile changes username", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("profile@test.com", hash)

      const updated = yield* svc.updateProfile(user.id, { username: "newname" })

      expect(updated.username).toBe("newname")
      expect(updated.email).toBe("profile@test.com")
      expect(updated.verified).toBe(0)
    }),
  )

  it.effect("updateProfile changing email resets verified", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("old@test.com", hash)

      yield* svc.verifyEmail(user.id)

      const updated = yield* svc.updateProfile(user.id, { email: "new@test.com" })

      expect(updated.email).toBe("new@test.com")
      expect(updated.verified).toBe(0)
    }),
  )

  it.effect("updateProfile changes password hash", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("oldpass")
      const user = yield* svc.create("passchange@test.com", hash)

      const newHash = yield* svc.hashPassword("newpass")
      yield* svc.updateProfile(user.id, { password_hash: newHash })

      const good = yield* svc.verifyPassword("newpass", newHash)
      expect(good).toBe(true)
    }),
  )

  it.effect("updateProfile partial update preserves other fields", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("partial@test.com", hash, "moderator", "original")

      const updated = yield* svc.updateProfile(user.id, { username: "changed" })

      expect(updated.username).toBe("changed")
      expect(updated.role).toBe("moderator")
      expect(updated.email).toBe("partial@test.com")
    }),
  )

  it.effect("getMessageCount returns 0 for new user", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("msgcount@test.com", hash)

      const count = yield* svc.getMessageCount(user.id)
      expect(count).toBe(0)
    }),
  )

  it.effect("incrementMessageCount increases from 0 to 1 to 2", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("increment@test.com", hash)

      yield* svc.incrementMessageCount(user.id)
      const c1 = yield* svc.getMessageCount(user.id)
      expect(c1).toBe(1)

      yield* svc.incrementMessageCount(user.id)
      const c2 = yield* svc.getMessageCount(user.id)
      expect(c2).toBe(2)
    }),
  )

  it.effect("hashPassword and verifyPassword roundtrip", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("correct-horse-battery-staple")

      const good = yield* svc.verifyPassword("correct-horse-battery-staple", hash)
      expect(good).toBe(true)

      const bad = yield* svc.verifyPassword("wrong", hash)
      expect(bad).toBe(false)
    }),
  )

  it.effect("createVerificationToken and consumeVerificationToken roundtrip", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("token@test.com", hash)

      const expiresAt = Date.now() + 3600_000
      const token = yield* svc.createVerificationToken(user.id, "verify_email", expiresAt)
      expect(typeof token).toBe("string")
      expect(token.length).toBeGreaterThan(0)

      const consumed = yield* svc.consumeVerificationToken(token, "verify_email")
      expect(Option.isSome(consumed)).toBe(true)
      if (Option.isSome(consumed)) {
        expect(consumed.value).toBe(user.id)
      }

      const consumedAgain = yield* svc.consumeVerificationToken(token, "verify_email")
      expect(Option.isNone(consumedAgain)).toBe(true)
    }),
  )

  it.effect("consumeVerificationToken returns none for invalid token", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const result = yield* svc.consumeVerificationToken("non-existent-token", "verify_email")
      expect(Option.isNone(result)).toBe(true)
    }),
  )

  it.effect("consumeVerificationToken returns none for expired token", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("pwd")
      const user = yield* svc.create("expired@test.com", hash)

      const expiresAt = Date.now() - 1000
      const token = yield* svc.createVerificationToken(user.id, "verify_email", expiresAt)

      const consumed = yield* svc.consumeVerificationToken(token, "verify_email")
      expect(Option.isNone(consumed)).toBe(true)
    }),
  )

  it.effect("refresh sessions rotate, allow a short concurrent refresh grace window, then revoke", () =>
    Effect.gen(function* () {
      const svc = yield* UserService.Service
      const hash = yield* svc.hashPassword("long-enough-password")
      const user = yield* svc.create("refresh@test.com", hash)
      const now = Date.now()

      yield* svc.issueRefreshSession("refresh-jti-one-123456", user.id, now + 60_000)
      expect(yield* svc.isRefreshSessionActive("refresh-jti-one-123456", user.id, now)).toBe(true)
      expect(
        yield* svc.rotateRefreshSession(
          "refresh-jti-one-123456",
          user.id,
          "refresh-jti-two-123456",
          now + 120_000,
          now + 1,
        ),
      ).toBe(true)
      expect(yield* svc.isRefreshSessionActive("refresh-jti-one-123456", user.id, now + 2)).toBe(false)
      expect(yield* svc.isRefreshSessionActive("refresh-jti-two-123456", user.id, now + 2)).toBe(true)
      // A second tab can refresh the old cookie during the short grace window.
      expect(
        yield* svc.rotateRefreshSession(
          "refresh-jti-one-123456",
          user.id,
          "refresh-jti-three-123456",
          now + 180_000,
          now + 3,
        ),
      ).toBe(true)
      expect(yield* svc.isRefreshSessionActive("refresh-jti-three-123456", user.id, now + 4)).toBe(true)

      // Reuse after the grace window is rejected.
      expect(
        yield* svc.rotateRefreshSession(
          "refresh-jti-one-123456",
          user.id,
          "refresh-jti-four-123456",
          now + 240_000,
          now + 30_002,
        ),
      ).toBe(false)

      yield* svc.revokeAllRefreshSessions(user.id, now + 30_003)
      expect(yield* svc.isRefreshSessionActive("refresh-jti-two-123456", user.id, now + 30_004)).toBe(false)
      expect(yield* svc.isRefreshSessionActive("refresh-jti-three-123456", user.id, now + 30_004)).toBe(false)
    }),
  )
})
