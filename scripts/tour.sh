#!/usr/bin/env bash
# Library tour: opens every algorithm in experiments/ in the real app and
# checks each one runs, shows a picture and keeps a frame rate (see
# app/shell/src/tour.rs). Needs the Mac, with the screen unlocked.
#
#   scripts/tour.sh                          # every algorithm
#   scripts/tour.sh glass,fractals/mandelbrot  # some experiments or algorithms
#
# Captures go to smoke-output/tour/ (or $SIMLAB_SMOKE_DIR/tour/), results to
# smoke-output/tour.json. The first visit to a native Rust algorithm builds it,
# which can take minutes.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! curl -s -o /dev/null http://localhost:5173/; then
  pnpm --dir app/ui install --frozen-lockfile
  pnpm --dir app/ui dev &
  VITE_PID=$!
  trap 'kill $VITE_PID 2>/dev/null' EXIT
  until curl -s -o /dev/null http://localhost:5173/; do sleep 0.2; done
fi

status=0
SIMLAB_SMOKE_TOUR="${1:-all}" SIMLAB_SMOKE_EXIT=1 cargo run -q -p simlab-app || status=$?
report="${SIMLAB_SMOKE_DIR:-smoke-output}/tour.json"
if [[ -f "$report" ]]; then
  # One line per failed algorithm, from the report.
  node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const failed = r.checks.filter((c) => !c.passed);
    for (const c of failed) console.log(`FAILED ${c.what}: ${c.detail}`);
    console.log(`${r.checks.length - failed.length}/${r.checks.length} checks passed${r.blocked ? `; blocked: ${r.blocked}` : ""}`);
  ' "$report"
fi
exit "$status"
