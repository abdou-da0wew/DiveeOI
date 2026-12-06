// DiveeOI scientific benchmark — Adaptive Performance profiles
// Measures: (a) live system-resource detection latency (5 runs), (b) computed
// targets for all four profiles from the SAME detected snapshot (computed
// class, per 09-data-graphs.md), (c) computeTargets() CPU cost.
//
// Run: bun reports/scientific-research/benchmarks/bench-adaptive.ts  (from repo root)
// Out: reports/scientific-research/benchmarks/results/bench-adaptive.json
// effect is not hoisted to the repo-root node_modules on this machine, so
// resolve it the way packages/db itself does — from packages/db/node_modules.
import { createRequire } from "node:module"
const requireFromDb = createRequire(new URL("../../../packages/db/src/adaptive/detect.ts", import.meta.url).href)
const { Effect } = requireFromDb("effect") as typeof import("effect")
import { detectSystemResources } from "../../../packages/db/src/adaptive/detect"
import { computeProfile, computeTargets } from "../../../packages/db/src/adaptive/profiles"
import { writeFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"

const PROFILES = ["comfortable", "balanced", "constrained", "critical"] as const
type Profile = (typeof PROFILES)[number]

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const out: any = {
  benchmark: "adaptive-profiles",
  date: new Date().toISOString(),
  detection_runs: [],
  snapshot: null,
  actual_profile: null,
  targets_by_profile: {},
  compute_targets_us_median: {},
}

// (a) detection latency — 5 independent runs
for (let i = 0; i < 5; i++) {
  const t0 = performance.now()
  const sys = await Effect.runPromise(detectSystemResources)
  const ms = performance.now() - t0
  out.detection_runs.push(ms)
  out.snapshot = sys
  console.log(`detect #${i + 1}: ${ms.toFixed(1)} ms -> profile would be ${computeProfile(sys)}`)
}
out.actual_profile = computeProfile(out.snapshot)

// (b) computed targets per profile from the same snapshot
const sys: any = out.snapshot
for (const p of PROFILES) {
  const t = computeTargets(sys, p)
  out.targets_by_profile[p] = t
}

// (c) computeTargets CPU cost (median of 200 calls per profile)
for (const p of PROFILES) {
  const samples: number[] = []
  for (let i = 0; i < 200; i++) {
    const t0 = performance.now()
    computeTargets(sys, p)
    samples.push((performance.now() - t0) * 1000)
  }
  out.compute_targets_us_median[p] = median(samples)
}

console.log("\nsnapshot:", JSON.stringify(out.snapshot))
console.log("actual profile:", out.actual_profile)
for (const p of PROFILES) {
  const t = out.targets_by_profile[p]
  console.log(`${p.padEnd(12)} rss=${t.rssTargetMB}MB heap=${t.heapTargetMB}MB concurrency=${t.maxToolConcurrency} llmBuf=${t.maxLLMStreamBuffer} sqlite=${t.sqliteCacheMB}MB gc=${t.gcIntervalMs}ms`)
}

const resultsDir = join(import.meta.dir, "results")
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, "bench-adaptive.json"), JSON.stringify(out, null, 2))
console.log("\nwritten:", join(resultsDir, "bench-adaptive.json"))
