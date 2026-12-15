import { afterEach, expect, test } from "bun:test"
import { GlobalBus } from "@/bus/global"

interface SayCall {
  text: string
  lang: string
  sessionId: string
  turnId: string
  chunk: number
}

interface InterruptCall {
  sessionId: string
  turnId: string
  reason: string
  token: string | null
}

interface CompleteCall {
  sessionId: string
  turnId: string
  token: string | null
}

const sayCalls: SayCall[] = []
const interruptCalls: InterruptCall[] = []
const completeCalls: CompleteCall[] = []
const audioRenderCalls: Array<{ body: Record<string, unknown>; token: string | null }> = []
let expectedBridgeToken = "bridge-test-secret-is-long-enough-for-production-tests"
let gateway: ReturnType<typeof startFakeGateway> | undefined

function startFakeGateway() {
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url)
      if (url.pathname === "/healthz") return new Response("ok")
      if (req.headers.get("x-voice-bridge") !== expectedBridgeToken) {
        return new Response("unauthorized", { status: 401 })
      }
      if (url.pathname === "/voice/say" && req.method === "POST") {
        return req.json().then((body) => {
          sayCalls.push(body as SayCall)
          return Response.json({ ok: true })
        })
      }
      if (url.pathname === "/voice/interrupt" && req.method === "POST") {
        return req.json().then((body) => {
          interruptCalls.push({
            ...(body as Omit<InterruptCall, "token">),
            token: req.headers.get("x-voice-bridge"),
          })
          return Response.json({ ok: true })
        })
      }
      if (url.pathname === "/voice/complete" && req.method === "POST") {
        return req.json().then((body) => {
          completeCalls.push({
            ...(body as Omit<CompleteCall, "token">),
            token: req.headers.get("x-voice-bridge"),
          })
          return Response.json({ ok: true })
        })
      }
      if (url.pathname === "/voice/render-audio" && req.method === "POST") {
        return req.json().then((body) => {
          audioRenderCalls.push({
            body: body as Record<string, unknown>,
            token: req.headers.get("x-voice-bridge"),
          })
          const wav = Buffer.alloc(48)
          wav.write("RIFF", 0)
          wav.write("WAVE", 8)
          return new Response(wav, { headers: { "content-type": "audio/wav" } })
        })
      }
      return new Response("not found", { status: 404 })
    },
  })
  server.unref()
  return {
    port: server.port ?? 0,
    stop: async () => server.stop(true),
  }
}

function emit(type: string, properties: Record<string, unknown>) {
  GlobalBus.emit("event", { payload: { type, properties } })
}

function message(sessionID: string, id: string, role: "user" | "assistant", extra: Record<string, unknown> = {}) {
  emit("message.updated", {
    sessionID,
    info: {
      id,
      sessionID,
      role,
      time: { created: 1 },
      ...extra,
    },
  })
}

function part(
  sessionID: string,
  messageID: string,
  id: string,
  type: "text" | "reasoning" = "text",
  extra: Record<string, unknown> = {},
) {
  emit("message.part.updated", {
    sessionID,
    part: {
      id,
      sessionID,
      messageID,
      type,
      text: "",
      time: { start: 2 },
      ...extra,
    },
  })
}

function delta(sessionID: string, messageID: string, partID: string, text: string) {
  emit("message.part.delta", {
    sessionID,
    messageID,
    partID,
    field: "text",
    delta: text,
  })
}

async function waitFor(check: () => boolean, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error("timed out waiting for voice bridge event")
}

afterEach(async () => {
  if (gateway) {
    await gateway.stop()
    gateway = undefined
  }
  sayCalls.length = 0
  interruptCalls.length = 0
  completeCalls.length = 0
  audioRenderCalls.length = 0
  delete process.env.VOICE_GATEWAY_URL
  delete process.env.VOICE_BRIDGE_TOKEN
})

test("voice bridge follows assistant turn lifecycle and stops cancelled speech", async () => {
  gateway = startFakeGateway()
  process.env.VOICE_GATEWAY_URL = `http://127.0.0.1:${gateway.port}`
  process.env.VOICE_BRIDGE_TOKEN = "bridge-test-secret-is-long-enough-for-production-tests"
  const VoiceBridge = await import("@/voice/bridge")
  expectedBridgeToken =
    new URL(
      VoiceBridge.gatewayWebSocketTarget({
        sessionID: "sess-voice-1",
        channelID: "sess-voice-1",
      }),
    ).searchParams.get("bridge") ?? ""
  expect(expectedBridgeToken.length).toBeGreaterThan(0)

  const { ticket } = await VoiceBridge.listen({ sessionID: "sess-voice-1", lang: "en", on: true })
  expect(typeof ticket).toBe("string")
  expect(VoiceBridge.consumeTicket(ticket ?? "")).toEqual({
    sessionID: "sess-voice-1",
    channelID: "sess-voice-1",
  })
  expect(VoiceBridge.consumeTicket(ticket ?? "")).toBeNull()

  emit("session.status", { sessionID: "sess-voice-1", status: { type: "busy" } })

  // User text is a text part too, but must never be echoed back to the user.
  message("sess-voice-1", "user-1", "user")
  part("sess-voice-1", "user-1", "user-text")
  delta("sess-voice-1", "user-1", "user-text", "Do not read the user's prompt aloud.")

  // Reasoning and text from another non-listening session must stay silent.
  message("sess-voice-1", "assistant-1", "assistant")
  part("sess-voice-1", "assistant-1", "reasoning-1", "reasoning")
  delta("sess-voice-1", "assistant-1", "reasoning-1", "Hidden chain of thought.")
  message("sess-other", "assistant-other", "assistant")
  part("sess-other", "assistant-other", "foreign-text")
  delta("sess-other", "assistant-other", "foreign-text", "Not attached.")

  part("sess-voice-1", "assistant-1", "answer-1")
  delta("sess-voice-1", "assistant-1", "answer-1", "Hello student. How are ")
  delta("sess-voice-1", "assistant-1", "answer-1", "you today? Fine.")
  part("sess-voice-1", "assistant-1", "answer-1", "text", { time: { start: 2, end: 3 } })

  await waitFor(() => sayCalls.length === 3)
  expect(sayCalls.map((call) => call.text)).toEqual(["Hello student.", "How are you today?", "Fine."])
  expect(sayCalls.every((call) => call.sessionId === "sess-voice-1")).toBe(true)
  expect(sayCalls.every((call) => call.lang === "en")).toBe(true)
  expect(sayCalls.every((call) => call.turnId === sayCalls[0]?.turnId)).toBe(true)
  expect(sayCalls.map((call) => call.chunk)).toEqual([0, 1, 2])
  expect(VoiceBridge.status().listening).toEqual(["sess-voice-1"])

  // A normal idle completion flushes the final assistant tail, then the
  // bridge serializes /voice/complete behind every /voice/say for this turn.
  emit("session.status", { sessionID: "sess-voice-1", status: { type: "idle" } })
  await waitFor(() => completeCalls.length === 1)
  expect(completeCalls[0]).toMatchObject({
    sessionId: "sess-voice-1",
    turnId: sayCalls[0]?.turnId,
    token: expectedBridgeToken,
  })
  expect(sayCalls).toHaveLength(3)

  // A second turn is cancelled while its last sentence is still buffered.
  emit("session.status", { sessionID: "sess-voice-1", status: { type: "busy" } })
  message("sess-voice-1", "assistant-2", "assistant")
  part("sess-voice-1", "assistant-2", "answer-2")
  delta("sess-voice-1", "assistant-2", "answer-2", "This unfinished sentence must be cancelled")
  message("sess-voice-1", "assistant-2", "assistant", {
    time: { created: 3, completed: 4 },
    error: { name: "MessageAbortedError", data: { message: "Aborted" } },
  })

  await waitFor(() => interruptCalls.length >= 2)
  expect(interruptCalls[0]).toMatchObject({
    sessionId: "sess-voice-1",
    reason: "superseded",
    token: expectedBridgeToken,
  })
  expect(interruptCalls[1]).toMatchObject({
    sessionId: "sess-voice-1",
    reason: "aborted",
    token: expectedBridgeToken,
  })
  expect(interruptCalls[0]?.turnId).toBe(sayCalls[0]?.turnId)
  expect(interruptCalls[1]?.turnId).not.toBe(interruptCalls[0]?.turnId)
  expect(completeCalls).toHaveLength(1)

  // Late provider deltas from the cancelled message cannot restart speech.
  delta("sess-voice-1", "assistant-2", "answer-2", " late stale output.")
  emit("session.status", { sessionID: "sess-voice-1", status: { type: "idle" } })
  await new Promise((resolve) => setTimeout(resolve, 30))
  expect(sayCalls).toHaveLength(3)

  const rendered = await VoiceBridge.renderAudio({ text: "A bounded narration", lang: "en" })
  expect(rendered.byteLength).toBe(48)
  expect(Buffer.from(rendered).toString("ascii", 0, 4)).toBe("RIFF")
  expect(audioRenderCalls).toHaveLength(1)
  expect(audioRenderCalls[0]?.token).toBe(expectedBridgeToken)
  expect(audioRenderCalls[0]?.body).toMatchObject({ text: "A bounded narration", lang: "en" })

  await VoiceBridge.listen({ sessionID: "sess-voice-1", lang: "en", on: false })
  expect(VoiceBridge.status().listening).toEqual([])
})
