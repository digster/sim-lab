#!/usr/bin/env bash
# Development: the interface from the Vite dev server (hot reload) inside the
# desktop app. Starts Vite unless one is already serving port 5173.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! curl -s -o /dev/null http://localhost:5173/; then
  pnpm --dir app/ui install --frozen-lockfile
  pnpm --dir app/ui dev &
  VITE_PID=$!
  trap 'kill $VITE_PID 2>/dev/null' EXIT
  until curl -s -o /dev/null http://localhost:5173/; do sleep 0.2; done
fi

cargo run -p simlab-app "$@"
