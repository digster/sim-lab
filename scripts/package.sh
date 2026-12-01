#!/usr/bin/env bash
# Builds the Mac app with the Tauri CLI (app/ui's dev dependency):
#   target/release/bundle/macos/Sim Lab.app
#   target/release/bundle/dmg/Sim Lab_<version>_<arch>.dmg
#
# The CLI builds the interface first (build.beforeBuildCommand), builds the
# release binary with the interface inside it, and bundles and ad-hoc signs
# it (bundle.macOS.signingIdentity "-": runs on this Mac; another Mac would
# need a Developer ID signature and notarization). The app reads the library
# from this checkout's experiments/ folder (or SIMLAB_EXPERIMENTS).
#
#   scripts/package.sh           build the bundles
#   scripts/package.sh --smoke   build them, then open the app the way Finder
#                                does (LaunchServices: a minimal PATH, no
#                                terminal) and run the smoke check inside it
set -euo pipefail
cd "$(dirname "$0")/.."

ROOT="$PWD"
APP="$ROOT/target/release/bundle/macos/Sim Lab.app"

pnpm --dir app/ui install --frozen-lockfile
# The CLI finds tauri.conf.json from the directory it runs in.
(cd app/shell && ../ui/node_modules/.bin/tauri build --bundles app,dmg)
codesign --verify "$APP"
echo "Built: $APP"

if [[ "${1:-}" == "--smoke" ]]; then
  echo "== Smoke check in the packaged app, opened through LaunchServices"
  OUT="$ROOT/smoke-output-app"
  rm -rf "$OUT"
  # -n: a new instance; -W: wait until it quits (the smoke check quits it).
  open -n -W --env SIMLAB_SMOKE=1 --env SIMLAB_SMOKE_EXIT=1 --env "SIMLAB_SMOKE_DIR=$OUT" "$APP"
  python3 - "$OUT/report.json" <<'PY'
import json, sys
report = json.load(open(sys.argv[1]))
for check in report["checks"]:
    print(("PASS " if check["passed"] else "FAIL ") + check["what"])
if report["blocked"]:
    print("BLOCKED", report["blocked"])
print("passed" if report["passed"] else "failed")
sys.exit(0 if report["passed"] else 1)
PY
fi
