#!/usr/bin/env bash
# DiepXuan fork — dev server wrapper.
#
# The fork layer is a build-time overlay (diepxuan/overlay + diepxuan/hooks), so
# `npm run dev` must run against a tree where the overlay has been injected.
# This wrapper injects in-place, runs the dev server, and restores the repo on
# exit. Prefer `node diepxuan/scripts/dev.mjs` — it is the maintained entry.
#
# Usage: diepxuan/scripts/dev.sh [--port 3000]
set -euo pipefail
cd "$(dirname "$0")/../.."

PORT="${PORT:-3000}"
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done

exec node diepxuan/scripts/dev.mjs --port "$PORT" "${args[@]}"
