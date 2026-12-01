#!/usr/bin/env bash
# Builds the Mac app bundle: target/release/bundle/macos/Sim Lab.app.
#
# Uses only cargo, pnpm and tools that ship with macOS (sips, iconutil,
# plutil, codesign): the release binary has the interface built into it
# (feature custom-protocol), and the bundle around it is an Info.plist, an
# icon and an ad-hoc signature. The app reads the library from this
# checkout's experiments/ folder (or SIMLAB_EXPERIMENTS).
#
#   scripts/package.sh           build the bundle
#   scripts/package.sh --smoke   build it, then open it the way Finder does
#                                (LaunchServices: a minimal PATH, no terminal)
#                                and run the smoke check inside it
set -euo pipefail
cd "$(dirname "$0")/.."

ROOT="$PWD"
APP="$ROOT/target/release/bundle/macos/Sim Lab.app"
VERSION="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' app/shell/tauri.conf.json)"

echo "== Interface"
pnpm --dir app/ui install --frozen-lockfile
pnpm --dir app/ui build

echo "== Release binary"
cargo build --release -p simlab-app --features custom-protocol

echo "== Bundle"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp target/release/simlab-app "$APP/Contents/MacOS/simlab-app"

# The icon set from the 512 px icon.
ICONSET="$(mktemp -d)/icon.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" app/shell/icons/icon.png --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  if [ "$double" -le 512 ]; then
    sips -z "$double" "$double" app/shell/icons/icon.png --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
  fi
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/icon.icns"

cat >"$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>Sim Lab</string>
  <key>CFBundleName</key><string>Sim Lab</string>
  <key>CFBundleExecutable</key><string>simlab-app</string>
  <key>CFBundleIdentifier</key><string>dev.simlab.app</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>MIT licence</string>
</dict>
</plist>
PLIST
plutil -lint "$APP/Contents/Info.plist" >/dev/null

# Ad-hoc signature: enough to run on this Mac (not for distribution).
codesign --force --sign - --timestamp=none "$APP"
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
