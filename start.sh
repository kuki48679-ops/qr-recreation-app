#!/usr/bin/env bash
set -euo pipefail
# Works in local virtualenvs (without activating) and on Railway/Render where
# pip installs `uvicorn` onto PATH.
if command -v uvicorn >/dev/null 2>&1; then
  exec uvicorn server:app --host 0.0.0.0 --port "${PORT:-3000}"
elif [ -x ".venv/bin/uvicorn" ]; then
  exec .venv/bin/uvicorn server:app --host 0.0.0.0 --port "${PORT:-3000}"
else
  exec python3 -m uvicorn server:app --host 0.0.0.0 --port "${PORT:-3000}"
fi
