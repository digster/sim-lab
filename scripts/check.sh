#!/usr/bin/env bash
# Everything CI would run, in order of speed. Needs a Mac with a GPU, and
# Google Chrome for the end-to-end tests. Pass --smoke to also run the
# desktop app's smoke check (opens a window for about a minute and a half),
# and --tour to open every algorithm in the library in the app afterwards
# (scripts/tour.sh; a few minutes, more when native programs build).
set -euo pipefail
cd "$(dirname "$0")/.."

smoke=false
tour=false
for arg in "$@"; do
  case "$arg" in
    --smoke) smoke=true ;;
    --tour) tour=true ;;
    *) echo "unknown option: $arg (use --smoke, --tour)" >&2; exit 2 ;;
  esac
done

echo "== Rust: format, lint, tests"
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

echo "== Python SDK"
(cd sdk/python && uv run --quiet pytest -q)

echo "== Experiments' own tests"
scripts/experiment-tests.sh

echo "== Interface: lint, types, unit tests, end-to-end"
pnpm --dir app/ui install --frozen-lockfile
pnpm --dir app/ui lint
pnpm --dir app/ui typecheck
pnpm --dir app/ui test
pnpm --dir app/ui e2e

if $smoke || $tour; then
  curl -s -o /dev/null http://localhost:5173/ || { pnpm --dir app/ui dev & trap 'kill %1' EXIT; sleep 3; }
fi
if $smoke; then
  echo "== Desktop app smoke check"
  SIMLAB_SMOKE=1 SIMLAB_SMOKE_EXIT=1 cargo run -q -p simlab-app
fi
if $tour; then
  echo "== Library tour"
  scripts/tour.sh
fi
echo "All checks passed."
