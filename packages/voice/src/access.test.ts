import { describe, expect, it } from "bun:test"
import { createVoiceChannelLease, createVoiceTicketStore, isValidBridgeToken } from "./access"

describe("voice gateway access control", () => {
  it("binds a one-time ticket to its issuing session", () => {
    let id = 0
    const tickets = createVoiceTicketStore({ createId: () => `id-${++id}` })
    const ticket = tickets.issue("session-a")

    expect(tickets.consume(ticket)).toEqual({ sessionID: "session-a", channelID: "session-a" })
    expect(tickets.consume(ticket)).toBeNull()
  })

  it("isolates pending sessions with private channels", () => {
    let id = 0
    const tickets = createVoiceTicketStore({ createId: () => `id-${++id}` })
    const first = tickets.issue("")
    const second = tickets.issue("")

    expect(tickets.consume(first)?.channelID).not.toBe(tickets.consume(second)?.channelID)
  })

  it("rejects expired tickets and consumes them only once", () => {
    let time = 10
    let id = 0
    const tickets = createVoiceTicketStore({ ttlMs: 30, now: () => time, createId: () => `ticket-${++id}` })
    const ticket = tickets.issue("session-a")
    time = 40

    expect(tickets.consume(ticket)).toBeNull()
    expect(tickets.consume(ticket)).toBeNull()
  })

  it("requires a configured, exact bridge token", () => {
    expect(isValidBridgeToken("", "anything")).toBe(false)
    expect(isValidBridgeToken("secret", null)).toBe(false)
    expect(isValidBridgeToken("secret", "wrong")).toBe(false)
    expect(isValidBridgeToken("secret", "secret")).toBe(true)
  })
})

describe("voice channel lease", () => {
  it("allows one channel and multiple connections from that same channel", () => {
    const lease = createVoiceChannelLease()

    expect(lease.acquire("session-a")).toBe(true)
    expect(lease.acquire("session-a")).toBe(true)
    expect(lease.owns("session-a")).toBe(true)
    expect(lease.current()).toBe("session-a")
  })

  it("rejects a second channel until the owner releases the lease", () => {
    const lease = createVoiceChannelLease()

    expect(lease.acquire("session-a")).toBe(true)
    expect(lease.acquire("session-b")).toBe(false)
    lease.release("session-b")
    expect(lease.current()).toBe("session-a")
    lease.release("session-a")
    expect(lease.acquire("session-b")).toBe(true)
  })

  it("does not allow empty channel identities", () => {
    const lease = createVoiceChannelLease()

    expect(lease.acquire("")).toBe(false)
    expect(lease.current()).toBeNull()
  })
})

describe("voice channel event routing", () => {
  it("delivers private transcript and TTS events only to sockets in the owning channel", async () => {
    const { sendToVoiceChannel } = await import("./access")
    const first: string[] = []
    const second: string[] = []
    const sockets = [
      { data: { channelID: "session-a" }, send: (data: string) => first.push(data) },
      { data: { channelID: "session-a" }, send: (data: string) => first.push(data) },
      { data: { channelID: "session-b" }, send: (data: string) => second.push(data) },
    ]

    expect(sendToVoiceChannel(sockets, "session-a", { type: "stt-final", text: "private" })).toBe(2)
    expect(first).toHaveLength(2)
    expect(second).toHaveLength(0)
    expect(JSON.parse(first[0]!)).toEqual({ type: "stt-final", text: "private" })
  })

  it("does not deliver private events without an owner channel", async () => {
    const { sendToVoiceChannel } = await import("./access")
    let delivered = 0
    const sockets = [{ data: { channelID: "session-a" }, send: () => delivered++ }]

    expect(sendToVoiceChannel(sockets, null, { type: "tts-audio" })).toBe(0)
    expect(delivered).toBe(0)
  })
})
