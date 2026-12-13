#!/usr/bin/env bash
# Voice runtime supply downloader/stager for Linux x86_64.
#
# Durable source archives and extracted assets live in:
#   artifacts/runtime-supplies/voice/linux-x64/
#
# Override DIVEEOI_VOICE_SUPPLY_DIR to use another persistent supply folder.
# DIVEEOI_VOICE_SUPPLY_BASE_URL, when set, points at the collection root and
# downloads are fetched from <base>/downloads/<relative-path>. In CDN mode we
# fail closed rather than silently falling back to an unrelated upstream host.
set -euo pipefail

BASE="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT=""
if command -v git >/dev/null 2>&1; then
  REPO_ROOT="$(git -C "$BASE" rev-parse --show-toplevel 2>/dev/null || true)"
fi
if [ -n "$REPO_ROOT" ]; then
  DEFAULT_SUPPLY_ROOT="$REPO_ROOT/artifacts/runtime-supplies/voice/linux-x64"
else
  DEFAULT_SUPPLY_ROOT="$BASE/supplies/linux-x64"
fi

SUPPLY_ROOT="${DIVEEOI_VOICE_SUPPLY_DIR:-$DEFAULT_SUPPLY_ROOT}"
DOWNLOADS_DIR="$SUPPLY_ROOT/downloads"
EXTRACTED_DIR="$SUPPLY_ROOT/extracted"
EXTRACTED_LIB_DIR="$EXTRACTED_DIR/lib"
EXTRACTED_MODELS_DIR="$EXTRACTED_DIR/models"
RUNTIME_LIB_DIR="$BASE/lib"
RUNTIME_MODELS_DIR="$BASE/models"
CHECKSUMS_FILE="$SUPPLY_ROOT/checksums.sha256"
CDN_BASE_URL="${DIVEEOI_VOICE_SUPPLY_BASE_URL:-}"

mkdir -p "$DOWNLOADS_DIR" "$EXTRACTED_LIB_DIR" "$EXTRACTED_MODELS_DIR" "$SUPPLY_ROOT/build-output" "$RUNTIME_LIB_DIR" "$RUNTIME_MODELS_DIR"

if [ "$(uname -s)" != "Linux" ] || [ "$(uname -m)" != "x86_64" ]; then
  echo "Unsupported voice runtime target: $(uname -s)/$(uname -m). This supply set currently supports Linux x86_64." >&2
  exit 1
fi

if [ -f "$CHECKSUMS_FILE" ]; then
  echo "VERIFY downloaded voice source assets"
  awk '$2 ~ /^downloads\//' "$CHECKSUMS_FILE" | (cd "$SUPPLY_ROOT" && sha256sum --check --quiet -) || {
    echo "Source archive checksum verification failed. Refusing to extract corrupted assets." >&2
    exit 1
  }
  if [ "${DIVEEOI_VERIFY_ALL_SUPPLIES:-0}" = "1" ]; then
    echo "VERIFY all extracted runtime assets"
    (cd "$SUPPLY_ROOT" && sha256sum --check --quiet "$CHECKSUMS_FILE") || {
      echo "Full supply checksum verification failed." >&2
      exit 1
    }
  fi
fi

record_checksum() {
  local relative="$1"
  local file="$SUPPLY_ROOT/$relative"
  local actual expected=""

  if [ -f "$CHECKSUMS_FILE" ]; then
    expected="$(awk -v wanted="$relative" '$2 == wanted { print $1; exit }' "$CHECKSUMS_FILE")"
  fi

  # Existing entries were verified by the source-archive preflight (or by an
  # explicit DIVEEOI_VERIFY_ALL_SUPPLIES=1 audit). Avoid re-reading gigabytes
  # of already-indexed model files just to rebuild the same index.
  if [ -n "$expected" ]; then
    return 0
  fi

  actual="$(sha256sum "$file" | awk '{print $1}')"
  printf '%s  %s\n' "$actual" "$relative" >> "$CHECKSUMS_FILE"
}

fetch_asset() {
  # fetch_asset <relative-download-path> <upstream-url> [expected-sha256]
  local relative="$1"
  local upstream_url="$2"
  local expected_sha="${3:-}"
  local destination="$DOWNLOADS_DIR/$relative"
  local partial="$destination.part"
  local source_url="$upstream_url"

  mkdir -p "$(dirname "$destination")"

  if [ ! -s "$destination" ]; then
    rm -f "$partial"
    if [ -n "$CDN_BASE_URL" ]; then
      source_url="${CDN_BASE_URL%/}/downloads/$relative"
      echo "FETCH CDN $relative"
    else
      echo "FETCH upstream $relative"
    fi

    curl -fL --retry 3 --retry-delay 2 --connect-timeout 20 \
      --output "$partial" "$source_url"
    if [ ! -s "$partial" ]; then
      rm -f "$partial"
      echo "Downloaded asset is empty: $relative" >&2
      exit 1
    fi
    mv "$partial" "$destination"
  else
    echo "KEEP existing source archive $relative"
  fi

  local actual
  actual="$(sha256sum "$destination" | awk '{print $1}')"
  if [ -n "$expected_sha" ] && [ "$actual" != "$expected_sha" ]; then
    echo "SHA-256 mismatch for $relative (expected $expected_sha, got $actual)" >&2
    exit 1
  fi
  record_checksum "downloads/$relative"
}

record_extracted_tree() {
  local directory="$1"
  local file relative
  while IFS= read -r -d '' file; do
    relative="${file#"$SUPPLY_ROOT"/}"
    record_checksum "$relative"
  done < <(find "$directory" -type f -print0)
}

TEMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TEMP_DIR"
}
trap cleanup EXIT

# ---------------------------------------------------------------- native libraries
ONNX_ARCHIVE="onnxruntime-linux-x64-1.32.0.tgz"
fetch_asset "$ONNX_ARCHIVE" \
  "https://sourceforge.net/projects/onnx-runtime.mirror/files/v1.32.0/onnxruntime-linux-x64-1.32.0.tgz/download"

ONNX_TEMP="$TEMP_DIR/onnxruntime"
mkdir -p "$ONNX_TEMP"
tar -xzf "$DOWNLOADS_DIR/$ONNX_ARCHIVE" -C "$ONNX_TEMP"

ONNX_LICENSE_SOURCE="$ONNX_TEMP/onnxruntime-linux-x64-1.32.0"
ONNX_LICENSE_DEST="$EXTRACTED_DIR/licenses/onnxruntime/1.32.0"
mkdir -p "$ONNX_LICENSE_DEST"
for metadata_file in LICENSE ThirdPartyNotices.txt README.md VERSION_NUMBER GIT_COMMIT_ID; do
  if [ -f "$ONNX_LICENSE_SOURCE/$metadata_file" ]; then
    cp -a "$ONNX_LICENSE_SOURCE/$metadata_file" "$ONNX_LICENSE_DEST/$metadata_file"
  fi
done

if [ ! -s "$EXTRACTED_LIB_DIR/libonnxruntime.so.1.32.0" ]; then
  find "$ONNX_TEMP" -name 'libonnxruntime.so*' -exec cp -a {} "$EXTRACTED_LIB_DIR/" \;
fi
if [ ! -s "$EXTRACTED_LIB_DIR/libonnxruntime_providers_shared.so" ]; then
  find "$ONNX_TEMP" -name 'libonnxruntime_providers_shared.so' -exec cp -a {} "$EXTRACTED_LIB_DIR/" \;
fi

if [ ! -e "$EXTRACTED_LIB_DIR/libonnxruntime.so" ]; then
  ONNX_VERSIONED="$(find "$EXTRACTED_LIB_DIR" -maxdepth 1 -type f -name 'libonnxruntime.so.*' | sort -V | tail -1)"
  if [ -z "$ONNX_VERSIONED" ]; then
    echo "ONNX Runtime archive does not contain a Linux x64 shared library." >&2
    exit 1
  fi
  ln -s "$(basename "$ONNX_VERSIONED")" "$EXTRACTED_LIB_DIR/libonnxruntime.so"
fi

VOSK_ARCHIVE="vosk-linux-x86_64-0.3.45.zip"
fetch_asset "$VOSK_ARCHIVE" \
  "https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-linux-x86_64-0.3.45.zip"

# Preserve licence and source metadata that the binary release archive omits.
fetch_asset "licenses/vosk-api/0.3.45/COPYING" \
  "https://raw.githubusercontent.com/alphacep/vosk-api/v0.3.45/COPYING"
fetch_asset "licenses/vosk-api/0.3.45/README.md" \
  "https://raw.githubusercontent.com/alphacep/vosk-api/v0.3.45/README.md"
fetch_asset "licenses/vosk-models/catalog.html" \
  "https://alphacephei.com/vosk/models"

mkdir -p "$EXTRACTED_DIR/licenses/vosk-api/0.3.45" "$EXTRACTED_DIR/licenses/vosk-models"
cp -a "$DOWNLOADS_DIR/licenses/vosk-api/0.3.45/." "$EXTRACTED_DIR/licenses/vosk-api/0.3.45/"
cp -a "$DOWNLOADS_DIR/licenses/vosk-models/catalog.html" "$EXTRACTED_DIR/licenses/vosk-models/catalog.html"

if [ ! -s "$EXTRACTED_LIB_DIR/libvosk.so" ]; then
  VOSK_TEMP="$TEMP_DIR/vosk"
  mkdir -p "$VOSK_TEMP"
  unzip -q -o "$DOWNLOADS_DIR/$VOSK_ARCHIVE" -d "$VOSK_TEMP"
  VOSK_LIBRARY="$(find "$VOSK_TEMP" -name 'libvosk.so*' -type f | head -1)"
  if [ -z "$VOSK_LIBRARY" ]; then
    echo "Vosk release archive does not contain libvosk.so." >&2
    exit 1
  fi
  cp -a "$VOSK_LIBRARY" "$EXTRACTED_LIB_DIR/libvosk.so"
fi

# ---------------------------------------------------------------- Vosk models
EN_MODEL_ARCHIVE="vosk-model-small-en-us-0.15.zip"
fetch_asset "$EN_MODEL_ARCHIVE" \
  "https://huggingface.co/grimso/vosk-models/resolve/main/vosk-model-small-en-us-0.15.zip" \
  "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"

AR_MODEL_ARCHIVE="vosk-model-ar-mgb2-0.4.zip"
fetch_asset "$AR_MODEL_ARCHIVE" \
  "https://alphacephei.com/vosk/models/vosk-model-ar-mgb2-0.4.zip"

AR_SMALL_MODEL_ARCHIVE="vosk-model-small-ar-tn-0.1-linto.zip"
fetch_asset "$AR_SMALL_MODEL_ARCHIVE" \
  "https://alphacephei.com/vosk/models/vosk-model-small-ar-tn-0.1-linto.zip"

VOSK_MODELS_TEMP="$TEMP_DIR/vosk-models"
vosk_model_complete() {
  local model="$1"
  local root="$2"
  case "$model" in
    vosk-model-small-en-us-0.15)
      [ -s "$root/$model/am/final.mdl" ] &&
      [ -s "$root/$model/graph/HCLr.fst" ] &&
      [ -s "$root/$model/graph/Gr.fst" ] &&
      [ -s "$root/$model/conf/model.conf" ]
      ;;
    vosk-model-ar-mgb2-0.4)
      [ -s "$root/$model/am/final.mdl" ] &&
      [ -s "$root/$model/graph/HCLG.fst" ] &&
      [ -s "$root/$model/conf/model.conf" ]
      ;;
    vosk-model-small-ar-tn-0.1-linto)
      [ -s "$root/$model/am/final.mdl" ] &&
      [ -s "$root/$model/graph/HCLr.fst" ] &&
      [ -s "$root/$model/graph/Gr.fst" ] &&
      [ -s "$root/$model/conf/model.conf" ]
      ;;
    *)
      return 1
      ;;
  esac
}

VOSK_MODELS_READY=1
for model in \
  vosk-model-small-en-us-0.15 \
  vosk-model-ar-mgb2-0.4 \
  vosk-model-small-ar-tn-0.1-linto; do
  if ! vosk_model_complete "$model" "$EXTRACTED_MODELS_DIR"; then
    VOSK_MODELS_READY=0
  fi
done

if [ "$VOSK_MODELS_READY" = "1" ]; then
  echo "KEEP existing extracted Vosk model trees"
else
  mkdir -p "$VOSK_MODELS_TEMP"
  for archive in "$EN_MODEL_ARCHIVE" "$AR_MODEL_ARCHIVE" "$AR_SMALL_MODEL_ARCHIVE"; do
    unzip -q -o "$DOWNLOADS_DIR/$archive" -d "$VOSK_MODELS_TEMP"
  done

  for model in \
    vosk-model-small-en-us-0.15 \
    vosk-model-ar-mgb2-0.4 \
    vosk-model-small-ar-tn-0.1-linto; do
    if ! vosk_model_complete "$model" "$VOSK_MODELS_TEMP"; then
      echo "Expected Vosk model is incomplete after extraction: $model" >&2
      exit 1
    fi
    mkdir -p "$EXTRACTED_MODELS_DIR/$model"
    cp -an "$VOSK_MODELS_TEMP/$model/." "$EXTRACTED_MODELS_DIR/$model/"
  done
fi

# ---------------------------------------------------------------- Supertonic 3
SUPER_ROOT="$DOWNLOADS_DIR/supertonic-3"
SUPER_ONNX="$SUPER_ROOT/onnx"
SUPER_STYLES="$SUPER_ROOT/voice_styles"
mkdir -p "$SUPER_ONNX" "$SUPER_STYLES"

SUPER_HF="https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323"
for filename in \
  duration_predictor.onnx \
  text_encoder.onnx \
  vector_estimator.onnx \
  vocoder.onnx \
  tts.json \
  unicode_indexer.json; do
  fetch_asset "supertonic-3/onnx/$filename" "$SUPER_HF/onnx/$filename"
done

for voice in M1 M2 M3 M4 M5 F1 F2 F3 F4 F5; do
  fetch_asset "supertonic-3/voice_styles/$voice.json" "$SUPER_HF/voice_styles/$voice.json"
done

fetch_asset "supertonic-3/LICENSE" "$SUPER_HF/LICENSE"
fetch_asset "supertonic-3/README.md" "$SUPER_HF/README.md"

SUPER_EXTRACTED="$EXTRACTED_MODELS_DIR/supertonic3"
if [ -s "$SUPER_EXTRACTED/onnx/vocoder.onnx" ] && [ -s "$SUPER_EXTRACTED/onnx/duration_predictor.onnx" ] && [ -s "$SUPER_EXTRACTED/voice_styles/M1.json" ]; then
  echo "KEEP existing extracted Supertonic 3 model tree"
else
  mkdir -p "$SUPER_EXTRACTED/onnx" "$SUPER_EXTRACTED/voice_styles"
  cp -an "$SUPER_ONNX/." "$SUPER_EXTRACTED/onnx/"
  cp -an "$SUPER_STYLES/." "$SUPER_EXTRACTED/voice_styles/"
fi

# ---------------------------------------------------------------- runtime staging
stage_tree() {
  local source="$1"
  local destination="$2"
  local resolved="$destination"
  local file relative target link_target

  if [ -L "$destination" ]; then
    resolved="$(readlink -f "$destination")"
    if [ -z "$resolved" ] || [ ! -d "$resolved" ]; then
      echo "Runtime path is a broken directory symlink: $destination" >&2
      exit 1
    fi
  elif [ -e "$destination" ]; then
    if [ ! -d "$destination" ]; then
      echo "Runtime destination exists and is not a directory: $destination" >&2
      exit 1
    fi
    resolved="$destination"
  else
    mkdir -p "$destination"
    resolved="$destination"
  fi

  while IFS= read -r -d '' file; do
    relative="${file#"$source"/}"
    target="$resolved/$relative"
    mkdir -p "$(dirname "$target")"
    if [ -e "$target" ] || [ -L "$target" ]; then
      # Preserve existing runtime data, but never silently stage a different
      # binary/model over it or accept a stale symlink in place of a file.
      if [ -L "$target" ] || [ ! -f "$target" ] || ! cmp -s "$file" "$target"; then
        echo "Existing runtime file differs from preserved supply asset: $target" >&2
        echo "Refusing to overwrite it; inspect the runtime and supply copies manually." >&2
        exit 1
      fi
      continue
    fi
    cp -a "$file" "$target"
  done < <(find "$source" -type f -print0)

  while IFS= read -r -d '' file; do
    relative="${file#"$source"/}"
    target="$resolved/$relative"
    link_target="$(readlink "$file")"
    mkdir -p "$(dirname "$target")"
    if [ -e "$target" ] || [ -L "$target" ]; then
      if [ ! -L "$target" ] || [ "$(readlink "$target")" != "$link_target" ]; then
        echo "Existing runtime symlink differs from preserved supply asset: $target" >&2
        exit 1
      fi
      continue
    fi
    ln -s "$link_target" "$target"
  done < <(find "$source" -type l -print0)
}

stage_tree "$EXTRACTED_LIB_DIR" "$RUNTIME_LIB_DIR"
stage_tree "$EXTRACTED_MODELS_DIR" "$RUNTIME_MODELS_DIR"

record_extracted_tree "$DOWNLOADS_DIR"
record_extracted_tree "$EXTRACTED_DIR"
record_extracted_tree "$SUPPLY_ROOT/build-output"

# Sort and deduplicate the SHA-256 index atomically. Existing entries are reused;
# only newly fetched or extracted files are hashed by record_checksum().
CHECKSUMS_TEMP="$SUPPLY_ROOT/checksums.sha256.tmp"
LC_ALL=C sort -k2,2 -u "$CHECKSUMS_FILE" > "$CHECKSUMS_TEMP"
mv "$CHECKSUMS_TEMP" "$CHECKSUMS_FILE"
python3 "$BASE/scripts/update-supply-manifest.py" --root "$SUPPLY_ROOT"

echo "VOICE-RUNTIME-SUPPLIES-READY"
echo "Supply root: $SUPPLY_ROOT"
echo "Runtime lib: $RUNTIME_LIB_DIR"
echo "Runtime models: $RUNTIME_MODELS_DIR"
echo "Checksums: $CHECKSUMS_FILE"
echo "ONNX Runtime: $RUNTIME_LIB_DIR/libonnxruntime.so"
echo "Vosk library: $RUNTIME_LIB_DIR/libvosk.so"
