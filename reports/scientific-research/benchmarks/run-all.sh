#!/usr/bin/env bash
# Run the full DiveeOI scientific benchmark suite from the repo root.
# Results: reports/scientific-research/benchmarks/results/*.json
set -uo pipefail
cd "$(dirname "$0")/../../.."   # repo root
B="reports/scientific-research/benchmarks"
BUN="${BUN:-/home/ababado/.bun/bin/bun}"
command -v "$BUN" >/dev/null 2>&1 || BUN="$(command -v bun || echo /home/ababado/.bun/bin/bun)"
mkdir -p "$B/results" "$B/logs"

echo "== environment record =="
bash "$B/record-env.sh" > "$B/logs/env.log" 2>&1 || echo "env record FAILED"

echo "== Coenx physics (JS scenes C1-C3 + native sidecar) =="
"$BUN" "$B/bench-physics.ts" 2>&1 | tee "$B/logs/physics.log"

echo "== Adaptive Performance profiles =="
"$BUN" "$B/bench-adaptive.ts" 2>&1 | tee "$B/logs/adaptive.log"

echo "== Voice Mode (chunker + autocorrect + live gateway TTS E2E) =="
"$BUN" "$B/bench-voice.ts" 2>&1 | tee "$B/logs/voice.log"

echo "== Learning gates (computed) =="
"$BUN" "$B/bench-learning.ts" 2>&1 | tee "$B/logs/learning.log"

# Preserve the real measured Colab-campaign ingest/query sample (different
# machine + commit — separate evidence class per §2.3).
if [ -f qa/campaign-2026-11-28/evidence/bench-learning.json ]; then
  cp qa/campaign-2026-11-28/evidence/bench-learning.json "$B/results/colab-bench-learning.json"
  echo "copied prior Colab measurement -> results/colab-bench-learning.json"
fi

echo "== results =="
ls -la "$B/results"
echo "suite complete"
