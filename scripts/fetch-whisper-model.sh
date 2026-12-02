#!/usr/bin/env bash
# fetch-whisper-model.sh — install faster-whisper into the voice venv and
# pre-download the int8 model so the first STT final doesn't stall on a download.
set -euo pipefail
REPO="$HOME/DiveeOI-ai-learning-update"
VENV="$REPO/packages/voice/.venv"
MODEL_SIZE="${1:-small}"

"$VENV/bin/python" -m pip install -q faster-whisper huggingface_hub

"$VENV/bin/python" - "$MODEL_SIZE" <<'PY'
import sys
from huggingface_hub import snapshot_download
size = sys.argv[1]
p = snapshot_download(f"Systran/faster-whisper-{size}")
print("MODEL_AT", p)
PY

"$VENV/bin/python" -c "import faster_whisper, numpy; print('faster-whisper OK', faster_whisper.__version__)"
