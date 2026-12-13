import { describe, expect, test } from "bun:test"
import {
  isPublicWebhookAddress,
  sendTaskWebhook,
  validatePublicWebhookUrl,
} from "./webhook"

describe("task webhook network policy", () => {
  test("rejects private, loopback, link-local, CGNAT and reserved IPv4", () => {
    for (const address of [
      "0.1.2.3",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "192.168.1.1",
      "198.18.0.1",
      "203.0.113.1",
      "224.0.0.1",
    ]) expect(isPublicWebhookAddress(address)).toBe(false)
    expect(isPublicWebhookAddress("1.1.1.1")).toBe(true)
    expect(isPublicWebhookAddress("8.8.8.8")).toBe(true)
  })

  test("rejects local and special-use IPv6, including IPv4-mapped private addresses", () => {
    for (const address of [
      "::",
      "::1",
      "fc00::1",
      "fe80::1",
      "ff02::1",
      "2001:db8::1",
      "2002:0808:0808::1",
      "::ffff:127.0.0.1",
    ]) expect(isPublicWebhookAddress(address)).toBe(false)
    expect(isPublicWebhookAddress("2606:4700:4700::1111")).toBe(true)
  })

  test("rejects local hostnames before DNS lookup", async () => {
    await expect(validatePublicWebhookUrl("http://localhost/hook")).rejects.toThrow("local or reserved")
    await expect(validatePublicWebhookUrl("https://printer.local/hook")).rejects.toThrow("local or reserved")
    await expect(validatePublicWebhookUrl("https://user:password@example.com/hook")).rejects.toThrow("embedded credentials")
  })

  test("rejects mixed public/private DNS answers", async () => {
    await expect(
      validatePublicWebhookUrl("https://hook.example.net", async () => [
        { address: "1.1.1.1", family: 4 },
        { address: "10.0.0.4", family: 4 },
      ]),
    ).rejects.toThrow("private, reserved")
  })

  test("allows public targets and rejects redirects without following them", async () => {
    let calls = 0
    const lookup = async () => [{ address: "1.1.1.1", family: 4 }]
    await expect(
      sendTaskWebhook("https://hook.example.net/task", { taskID: "t1" }, {
        lookup,
        transport: async (url, body, pinnedAddress, timeoutMs) => {
          calls += 1
          expect(url.hostname).toBe("hook.example.net")
          expect(body).toContain("t1")
          expect(pinnedAddress.address).toBe("1.1.1.1")
          expect(timeoutMs).toBeGreaterThan(0)
          throw new Error("Webhook redirects are not followed. Configure the final public URL directly.")
        },
      }),
    ).rejects.toThrow("Webhook redirects are not followed")
    expect(calls).toBe(1)
  })

  test("sends bounded public webhook requests and reads the bounded response", async () => {
    let received = ""
    const result = await sendTaskWebhook("https://hook.example.net/task", { taskID: "t2" }, {
      lookup: async () => [{ address: "1.1.1.1", family: 4 }],
      transport: async (_url, body, pinnedAddress) => {
        received = body
        expect(pinnedAddress).toEqual({ address: "1.1.1.1", family: 4 })
        return { status: 202, body: "accepted" }
      },
    })
    expect(received).toContain("t2")
    expect(result).toContain("HTTP 202 accepted")
  })
})
