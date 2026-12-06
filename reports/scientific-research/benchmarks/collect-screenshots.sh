#!/usr/bin/env bash
# Collect the REAL app-flow screenshots from the repo's own QA evidence into
# the research package, with provenance metadata. These are genuine captures
# made during the 2026-11-28 and 2026-12-01 QA campaigns on this repo.
set -euo pipefail
cd "$(dirname "$0")/../../.."   # repo root
B="reports/scientific-research/benchmarks/screenshots"
mkdir -p "$B"

cp qa/campaign-2026-11-28/evidence/m-ui-1-home.png            "$B/real-mobile-1-home.png"
cp qa/campaign-2026-11-28/evidence/m-ui-2-remote-sessions.png "$B/real-mobile-2-remote-sessions.png"
cp qa/campaign-2026-11-28/evidence/m-ui-3-add-host.png        "$B/real-mobile-3-add-host.png"
cp qa/campaign-2026-11-28/evidence/m-ui-4-memory-features.png "$B/real-mobile-4-memory-features.png"
cp qa/campaign-2026-11-28/evidence/render-frame100.png        "$B/real-coenx-render-frame100.png"
cp qa/evidence-2026-12-01/voice-shots/live-0-session-view.png "$B/real-voice-0-session-view.png"
cp qa/evidence-2026-12-01/voice-shots/live-1-voice-off.png    "$B/real-voice-1-voice-off.png"
cp qa/evidence-2026-12-01/voice-shots/live-2-listening.png    "$B/real-voice-2-listening.png"
cp qa/evidence-2026-12-01/voice-shots/live-3-prompt-typed.png "$B/real-voice-3-prompt-typed.png"
cp qa/evidence-2026-12-01/voice-shots/live-5-session-final.png "$B/real-voice-4-session-final.png"

python3 - "$B" <<'PYEOF'
import json, os, sys, struct
from pathlib import Path

def png_size(p):
    with open(p, "rb") as f:
        f.seek(16)
        w, h = struct.unpack(">II", f.read(8))
    return w, h

B = Path(sys.argv[1])
shots = sorted(B.glob("*.png"))
manifest = {
    "provenance": "REAL captures from this repository's QA campaigns (not mockups): "
                  "qa/evidence-2026-12-01/voice-shots/* (voice-mode E2E flow, 2026-12-01) and "
                  "qa/campaign-2026-11-28/evidence/* (mobile UI flow + Coenx render frame, 2026-11-28). "
                  "fresh-*.png files (if present) were captured by benchmarks/probe-app-screens.ts "
                  "against the live app UI via Playwright on this host.",
    "files": [],
}
for p in shots:
    w, h = png_size(p)
    manifest["files"].append({"name": p.name, "size_px": [w, h], "bytes": p.stat().st_size})
(B / "manifest.json").write_text(json.dumps(manifest, indent=2))
print(json.dumps(manifest, indent=2))
PYEOF
echo "screenshots collected"
