import { describe, expect, test } from "bun:test"
import {
  createVoiceGatewayChildEnvironment,
  DEFAULT_VOICE_GATEWAY_URL,
  resolveVoiceGatewayConfig,
} from "./gateway-config"

const generatedToken = "generated-voice-bridge-token-0001"

describe("voice gateway secure configuration", () => {
  test("defaults to a loopback-only local gateway", () => {
    const config = resolveVoiceGatewayConfig({}, generatedToken)
    expect(config.url.href).toBe(new URL(DEFAULT_VOICE_GATEWAY_URL).href)
    expect(config.external).toBe(false)
    expect(config.bridgeToken).toBe(generatedToken)
  })

  test("requires a strong shared token for external gateways", () => {
    expect(() => resolveVoiceGatewayConfig({ VOICE_GATEWAY_URL: "https://voice.example.com" }, generatedToken)).toThrow(
      "VOICE_BRIDGE_TOKEN is required",
    )

    const config = resolveVoiceGatewayConfig(
      {
        VOICE_GATEWAY_URL: "https://voice.example.com",
        VOICE_BRIDGE_TOKEN: "external-voice-bridge-token-which-is-long",
      },
      generatedToken,
    )
    expect(config.external).toBe(true)
    expect(config.url.protocol).toBe("https:")
  })

  test("rejects clear-text remote endpoints, malformed loopback lookalikes and URL injection", () => {
    for (const value of [
      "http://voice.example.com",
      "http://127.attacker.example",
      "http://user:pass@127.0.0.1:4747",
      "http://127.0.0.1:4747/?token=leak",
      "http://127.0.0.1:4747/voice",
      "ftp://127.0.0.1:4747",
    ]) {
      expect(() =>
        resolveVoiceGatewayConfig(
          { VOICE_GATEWAY_URL: value, VOICE_BRIDGE_TOKEN: "external-voice-bridge-token-which-is-long" },
          generatedToken,
        ),
      ).toThrow()
    }
  })

  test("rejects weak configured bridge tokens", () => {
    expect(() => resolveVoiceGatewayConfig({ VOICE_BRIDGE_TOKEN: "short" }, generatedToken)).toThrow(
      "at least 32 characters",
    )
  })

  test("passes only allowlisted environment and the explicitly selected STT key", () => {
    const config = resolveVoiceGatewayConfig({ VOICE_CLOUD_STT_API_KEY_ENV: "DEEPGRAM_API_KEY" }, generatedToken)
    const child = createVoiceGatewayChildEnvironment(
      {
        PATH: "/usr/bin",
        HOME: "/home/test",
        DATABASE_URL: "mongodb://secret",
        OPENAI_API_KEY: "not-selected",
        DEEPGRAM_API_KEY: "selected-stt-secret",
        VOICE_CLOUD_STT_API_KEY_ENV: "DEEPGRAM_API_KEY",
        VOICE_HOST: "0.0.0.0",
        VOICE_PORT: "9999",
        VOICE_BRIDGE_TOKEN: "parent-secret",
        SSL_CERT_FILE: "/etc/ssl/cert.pem",
      },
      config,
    )

    expect(child.PATH).toBe("/usr/bin")
    expect(child.HOME).toBe("/home/test")
    expect(child.SSL_CERT_FILE).toBe("/etc/ssl/cert.pem")
    expect(child.DEEPGRAM_API_KEY).toBe("selected-stt-secret")
    expect(child.OPENAI_API_KEY).toBeUndefined()
    expect(child.DATABASE_URL).toBeUndefined()
    expect(child.VOICE_HOST).toBe("127.0.0.1")
    expect(child.VOICE_PORT).toBe("4747")
    expect(child.VOICE_BRIDGE_TOKEN).toBe(generatedToken)
  })
})
