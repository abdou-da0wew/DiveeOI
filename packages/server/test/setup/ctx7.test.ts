import { expect, test } from "bun:test"
import { Effect } from "effect"
import { Config } from "../../src/config/config"
import * as Agent from "../../src/agent/agent"
import * as Truncate from "../../src/tool/truncate"
import { getCtx7Defs } from "../../src/setup/ctx7"

test("Context7 tool discovery reads global config before a workspace exists", async () => {
  const previousDisabled = process.env.DIVEEOI_CTX7_DISABLED
  const previousApiKey = process.env.UPSTASH_CONTEXT7_API_KEY
  delete process.env.DIVEEOI_CTX7_DISABLED
  delete process.env.UPSTASH_CONTEXT7_API_KEY

  let globalReads = 0
  let instanceReads = 0
  const config = {
    get: () => {
      instanceReads += 1
      return Effect.die(new Error("instance config must not be read during global startup"))
    },
    getGlobal: () => {
      globalReads += 1
      return Effect.succeed({ builtin: { ctx7: { enabled: false } } })
    },
  } as unknown as Config.Interface

  try {
    const withConfig = Effect.provideService(getCtx7Defs(), Config.Service, config)
    const withTruncate = Effect.provideService(
      withConfig,
      Truncate.Service,
      {} as unknown as Truncate.Interface,
    )
    const withAgent = Effect.provideService(
      withTruncate,
      Agent.Service,
      {} as unknown as Agent.Interface,
    )
    const definitions = await Effect.runPromise(withAgent)

    expect(definitions).toEqual([])
    expect(globalReads).toBe(1)
    expect(instanceReads).toBe(0)
  } finally {
    if (previousDisabled === undefined) delete process.env.DIVEEOI_CTX7_DISABLED
    else process.env.DIVEEOI_CTX7_DISABLED = previousDisabled
    if (previousApiKey === undefined) delete process.env.UPSTASH_CONTEXT7_API_KEY
    else process.env.UPSTASH_CONTEXT7_API_KEY = previousApiKey
  }
})
