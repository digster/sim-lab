#!/usr/bin/env bash
# A release build of the desktop app with the interface bundled inside it
# (no dev server needed).
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm --dir app/ui install --frozen-lockfile
pnpm --dir app/ui build
cargo run --release -p simlab-app --features custom-protocol "$@"
