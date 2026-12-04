// s18-ui-shots.ts v2 — REAL app, REAL server, auth endpoints mocked exactly
// like the app's own e2e suite does (no credentials used). Old-headless
// chrome (new headless hangs on this box). Clean profile => console errors
// are app-only, no userscript noise.
import { chromium } from "@playwright/test"
import { mkdirSync } from "node:fs"

const OUT = "/home/ababado/DiveeOI-ai-learning-update/packages/app/s18-shots"
mkdirSync(OUT, { recursive: true })
const TABS = ["General", "Shortcuts", "Servers", "Features", "LLM", "Providers", "Models", "Tasks", "Targeted Learning", "Remote Sessions", "Voice"]

const browser = await chromium.launch({
  headless: true,
  channel: "chrome",
  timeout: 30000,
  ignoreDefaultArgs: ["--headless"],
  args: ["--headless=old", "--disable-extensions", "--no-first-run", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage"],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors: string[] = []
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 150)) })
page.on("pageerror", (e) => errors.push("PAGEERROR " + String(e).slice(0, 150)))

// auth/prefs mock — same endpoints the app's own e2e suite mocks
await page.route("**/*", async (route) => {
  const url = new URL(route.request().url())
  if (["/prefs/global", "/prefs/local", "/api/prefs/global", "/api/prefs/local", "/api/auth/refresh", "/global/health"].includes(url.pathname)) {
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
  }
  return route.continue()
})

await page.goto("http://127.0.0.1:4097", { waitUntil: "domcontentloaded", timeout: 30000 })
await page.waitForTimeout(8000)
await page.screenshot({ path: `${OUT}/00-landing.png` })
console.log("URL:", page.url())

let opened = false
await page.keyboard.press("Control+Comma").catch(() => {})
await page.waitForTimeout(1500)
if ((await page.locator('[data-action*="settings-tab"]').count()) > 0) opened = true
if (!opened) {
  for (const sel of ['[aria-label*="ettings" i]', '[title*="ettings" i]', 'button:has-text("Settings")']) {
    const btn = page.locator(sel).first()
    if ((await btn.count()) > 0) { await btn.click().catch(() => {}); await page.waitForTimeout(1500)
      if ((await page.locator('[data-action*="settings-tab"]').count()) > 0) { opened = true; break } }
  }
}
console.log("SETTINGS_OPENED:", opened)
if (!opened) {
  const hints = await page.evaluate(() => {
    const out: string[] = []
    document.querySelectorAll("button,[data-action],[aria-label],[title]").forEach((el) => {
      const t = (el.textContent || "").trim().slice(0, 30)
      const a = el.getAttribute("data-action") || el.getAttribute("aria-label") || el.getAttribute("title") || ""
      if (t || a) out.push(`${el.tagName}[${a}] ${t}`)
    })
    return out.slice(0, 35)
  })
  console.log("HINTS:", JSON.stringify(hints))
}

for (const name of TABS) {
  const tab = page.locator("button", { hasText: name }).first()
  if ((await tab.count()) === 0) { console.log("MISS", name); continue }
  await tab.click().catch((e) => console.log("CLICKFAIL", name, String(e).slice(0, 80)))
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/${name.replace(/\s+/g, "-").toLowerCase()}.png` })
  console.log("SHOT", name)
}
console.log("CONSOLE_ERRORS:", errors.length)
for (const e of errors.slice(0, 8)) console.log("  ", e)
await browser.close()
