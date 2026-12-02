#!/usr/bin/env bash
# Everything CI would run, in order of speed. Needs a Mac with a GPU, and
# Google Chrome for the end-to-end tests. Pass --smoke to also run the
# desktop app's smoke check (opens a window for ~10 s).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Rust: format, lint, tests"
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

echo "== Python SDK"
(cd sdk/python && uv run --quiet pytest -q)

echo "== Experiments' own tests"
node --experimental-strip-types --no-warnings experiments/grid-pathfinding/tests/paths.test.mjs

echo "== Interface: lint, types, unit tests, end-to-end"
pnpm --dir app/ui install --frozen-lockfile
pnpm --dir app/ui lint
pnpm --dir app/ui typecheck
pnpm --dir app/ui test
pnpm --dir app/ui e2e

if [[ "${1:-}" == "--smoke" ]]; then
  echo "== Desktop app smoke check"
  curl -s -o /dev/null http://localhost:5173/ || { pnpm --dir app/ui dev & trap 'kill %1' EXIT; sleep 3; }
  SIMLAB_SMOKE=1 SIMLAB_SMOKE_EXIT=1 cargo run -q -p simlab-app
fi
echo "All checks passed."
