// DiveeOI scientific benchmark — Targeted Learning gates (computed class)
// The repo's own retrieval-quality gate logic (packages/learning/src/eval/gates.ts)
// decides when the dense index (HNSW) must be enabled from measured p95 latency,
// corpus size, and a latency target. This benchmark sweeps the real decision
// function across the parameter space so the report can plot the actual policy
// boundary of the code under study — NOT a measured retrieval run.
//
// A full measured retrieval campaign (300-1000 labelled queries, embedding,
// ablation) is defined in 06-methodology-and-experiments.md §4 and remains
// deferred; the 2026-11-28 Colab campaign produced a real measured ingest +
// query sample (qa/campaign-2026-11-28/evidence/bench-learning.json) which is
// copied into results/ as colab-bench-learning.json for the comparison graph.
//
// Run: bun reports/scientific-research/benchmarks/bench-learning.ts  (from repo root)
// Out: reports/scientific-research/benchmarks/results/bench-learning-gates.json
import { hnswDecision } from "../../../packages/learning/src/eval/gates"
import { writeFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"

const TARGET_MS = 200
const CORPUS_SIZES = [1000, 5000, 12735, 50000, 100000]
const P95_SWEEP = [1, 2, 5, 10, 20, 40, 60, 80, 120, 160, 200, 300, 500]

const out: any = {
  benchmark: "learning-hnsw-gate",
  date: new Date().toISOString(),
  evidence_class: "computed (real repo decision logic swept over parameter space)",
  target_ms: TARGET_MS,
  sweep: [],
}

for (const n of CORPUS_SIZES) {
  const row: any = { corpus_chunks: n, decisions: [] }
  for (const p95 of P95_SWEEP) {
    const d: any = hnswDecision(p95, n, TARGET_MS)
    row.decisions.push({ p95_ms: p95, ...d })
  }
  out.sweep.push(row)
  const firstDense = row.decisions.find((x: any) => (x.engine ?? x.decision ?? JSON.stringify(x)).toString().match(/hnsw|dense/i))
  console.log(`corpus=${n}: first dense/hnsw switch at p95=`, firstDense ? firstDense.p95_ms : "none in sweep", JSON.stringify(row.decisions[0]))
}

const resultsDir = join(import.meta.dir, "results")
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, "bench-learning-gates.json"), JSON.stringify(out, null, 2))
console.log("written:", join(resultsDir, "bench-learning-gates.json"))
