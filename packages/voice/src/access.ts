import { randomUUID, timingSafeEqual } from "node:crypto"

export interface VoiceTicketContext {
  sessionID: string
  channelID: string
}

export interface VoiceTicketStore {
  issue(sessionID: string): string
  consume(ticket: string): VoiceTicketContext | null
}

export function createVoiceTicketStore(options: {
  ttlMs?: number
  now?: () => number
  createId?: () => string
} = {}): VoiceTicketStore {
  const ttlMs = options.ttlMs ?? 30_000
  const now = options.now ?? Date.now
  const createId = options.createId ?? randomUUID
  const tickets = new Map<string, { expiresAt: number; context: VoiceTicketContext }>()

  return {
    issue(sessionID) {
      const currentTime = now()
      for (const [value, entry] of tickets) {
        if (entry.expiresAt <= currentTime) tickets.delete(value)
      }

      const ticket = createId()
      tickets.set(ticket, {
        expiresAt: currentTime + ttlMs,
        context: {
          sessionID,
          // Pending sessions have no durable ID yet. Give them a private channel
          // so separate new-session pages cannot receive each other's audio.
          channelID: sessionID || createId(),
        },
      })
      return ticket
    },

    consume(ticket) {
      const entry = tickets.get(ticket)
      if (!entry) return null
      tickets.delete(ticket)
      if (entry.expiresAt <= now()) return null
      return { ...entry.context }
    },
  }
}

export function isValidBridgeToken(configuredToken: string, suppliedToken: string | null | undefined): boolean {
  if (!configuredToken || !suppliedToken) return false
  const expected = Buffer.from(configuredToken)
  const actual = Buffer.from(suppliedToken)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export interface VoiceChannelLease {
  acquire(channelID: string): boolean
  release(channelID: string): void
  owns(channelID: string): boolean
  current(): string | null
}

export function createVoiceChannelLease(): VoiceChannelLease {
  let owner: string | null = null

  return {
    acquire(channelID) {
      if (!channelID) return false
      if (owner !== null && owner !== channelID) return false
      owner = channelID
      return true
    },
    release(channelID) {
      if (owner === channelID) owner = null
    },
    owns(channelID) {
      return owner === channelID
    },
    current() {
      return owner
    },
  }
}

export interface VoiceChannelRecipient {
  data: { channelID: string }
  send(data: string): unknown
}

export function sendToVoiceChannel(
  sockets: Iterable<VoiceChannelRecipient>,
  channelID: string | null | undefined,
  message: unknown,
): number {
  if (!channelID) return 0
  const data = JSON.stringify(message)
  let delivered = 0
  for (const socket of sockets) {
    if (socket.data.channelID !== channelID) continue
    socket.send(data)
    delivered++
  }
  return delivered
}
