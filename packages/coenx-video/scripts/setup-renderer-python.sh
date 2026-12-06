#!/usr/bin/env bash
set -euo pipefail

PACKAGE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${PYTHON:-python3}"
VENV_DIR="${PACKAGE_DIR}/.venv"

"${PYTHON_BIN}" -m venv "${VENV_DIR}"
"${VENV_DIR}/bin/python" -m pip install --disable-pip-version-check -r "${PACKAGE_DIR}/python-requirements.txt"
printf 'Coenx renderer Python dependencies installed in %s\n' "${VENV_DIR}"
