// s18-ui-probe.ts — open the app in headless Chrome (CLEAN profile, no
// userscripts), screenshot what renders, dump clickable nav hints.
// Run with bun on the laptop.
import { chromium } from "playwright"
import { mkdtempSync } from "node:fs"
import path from "node:path"
import os from "node:os"

const OUT = "/tmp/s18-ui"
const profile = mkdtempSync(path.join(os.tmpdir(), "s18-clean-"))

const browser = await chromium.launch({
  headless: true,
  channel: "chrome", // system chrome, fresh profile => no vencord/tampermonkey
  args: ["--disable-extensions", "--no-first-run"],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors: string[] = []
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 160))
})
page.on("pageerror", (e) => errors.push("PAGEERROR " + String(e).slice(0, 160)))

await page.goto("http://127.0.0.1:4097", { waitUntil: "domcontentloaded", timeout: 20000 })
await page.waitForTimeout(6000)
await page.screenshot({ path: `${OUT}-landing.png` })

const hints = await page.evaluate(() => {
  const out: string[] = []
  const grab = (sel: string, tag: string) =>
    document.querySelectorAll(sel).forEach((el) => {
      const t = (el.textContent || "").trim().slice(0, 40)
      const a = el.getAttribute("data-action") || el.getAttribute("aria-label") || el.getAttribute("title") || ""
      if (t || a) out.push(`${tag}[${a}] ${t}`)
    })
  grab("button", "btn")
  grab("[data-action]", "act")
  grab("h1,h2", "h")
  return out.slice(0, 40)
})
console.log("URL:", page.url())
console.log("HINTS:")
for (const h of hints) console.log(" ", h)
console.log("CONSOLE ERRORS:", errors.length)
for (const e of errors.slice(0, 8)) console.log("  ", e)
await browser.close()
