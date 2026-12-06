// DiveeOI research — fresh Playwright captures of the REAL running app UI.
// Modeled on packages/app/s18-ui-probe.ts (the repo's own UI probe).
// Captures: landing/home, nav hints, session view, settings tabs reachable
// from the UI. Screenshots go to reports/scientific-research/benchmarks/screenshots/.
//
// Usage: bun reports/scientific-research/benchmarks/probe-app-screens.ts [baseURL]
import { chromium } from "playwright"
import { writeFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"

const BASE = process.argv[2] ?? "http://127.0.0.1:3000"
const OUT = join(import.meta.dir, "screenshots")
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  headless: true,
  args: ["--disable-extensions", "--no-first-run", "--no-sandbox"],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors: string[] = []
page.on("pageerror", (e) => errors.push("PAGEERROR " + String(e).slice(0, 160)))
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)) })

async function shoot(name: string) {
  const p = join(OUT, `fresh-${name}.png`)
  await page.screenshot({ path: p })
  console.log("shot:", p)
}

async function hints(): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    const grab = (sel: string, tag: string) =>
      document.querySelectorAll(sel).forEach((el) => {
        const t = (el.textContent || "").trim().slice(0, 40)
        const a = el.getAttribute("data-action") || el.getAttribute("aria-label") || el.getAttribute("title") || ""
        if (t || a) out.push(`${tag}[${a}] ${t}`)
      })
    grab("button", "btn")
    grab("[data-action]", "act")
    grab("a", "a")
    grab("h1,h2,h3", "h")
    return out.slice(0, 60)
  })
}

const report: any = { base: BASE, date: new Date().toISOString(), steps: [], errors: [] }

try {
  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 25000 })
  await page.waitForTimeout(6000)
  await shoot("0-landing")
  report.steps.push({ step: "landing", hints: await hints() })

  // Try to open the first visible session from the home list.
  const sessionLink = await page.$('a[href*="/session/"], [data-action*="session"]')
  if (sessionLink) {
    await sessionLink.click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(5000)
    await shoot("1-session-view")
    report.steps.push({ step: "session", url: page.url(), hints: await hints() })
  }

  // Try the settings surface and its tabs.
  const settingsBtn = await page.$('[data-action*="setting"], button:has-text("Settings"), [aria-label*="etting"]')
  if (settingsBtn) {
    await settingsBtn.click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(3500)
    await shoot("2-settings")
    report.steps.push({ step: "settings", url: page.url(), hints: await hints() })
    for (const tab of ["Voice", "Learning", "Performance", "Memory", "Remote"]) {
      const t = await page.$(`button:has-text("${tab}"), [role="tab"]:has-text("${tab}")`)
      if (t) {
        await t.click({ timeout: 4000 }).catch(() => {})
        await page.waitForTimeout(2500)
        await shoot(`3-settings-${tab.toLowerCase()}`)
        report.steps.push({ step: `settings-${tab}`, url: page.url() })
      }
    }
  }
} catch (e) {
  report.errors.push(String(e).slice(0, 300))
}
report.errors = errors.slice(0, 20)
writeFileSync(join(OUT, "probe-report.json"), JSON.stringify(report, null, 2))
console.log("report written; errors seen:", errors.length)
await browser.close()
