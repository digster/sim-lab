#!/usr/bin/env bash
# The checks that run off the Mac, in a Linux container (a Claude Code cloud
# session): everything in check.sh except what needs macOS itself.
#
# - Rust: format; clippy and tests for simlab-core, simlab-render and
#   simlab-sdk, with the GPU tests on SwiftShader (a software Vulkan device
#   that ships with the container's Chromium); then the macOS crates
#   (simlab-app included) type-checked and linted for aarch64-apple-darwin.
#   That catches compile errors in Mac-only code, not behaviour.
# - Python SDK tests; the interface's lint, types, unit and end-to-end tests
#   (on the pre-installed Chromium).
#
# Not covered (run scripts/check.sh --smoke on the Mac): the app itself, its
# smoke check, WKWebView, Metal, native Rust and C/C++ programs. Reference
# images are compared here but only written on a Mac; the few shaders that
# cannot match Metal on another GPU are compared more loosely here (OFF_METAL
# in app/render/tests/seed_shaders.rs).
set -euo pipefail
cd "$(dirname "$0")/.."

# SwiftShader's Vulkan driver, from the pre-installed Chromium.
icd=$(ls /opt/pw-browsers/chromium-*/chrome-linux64/vk_swiftshader_icd.json 2>/dev/null | head -1 || true)
if [[ -z "${VK_ICD_FILENAMES:-}" && -n "$icd" ]]; then
  export VK_ICD_FILENAMES="$icd"
fi
# Mac-target builds and their caches stay out of the main target folder.
mac_target_dir="${SIMLAB_MAC_TARGET_DIR:-target/aarch64-check}"
linux_crates=(-p simlab-core -p simlab-render -p simlab-sdk)

echo "== Rust: format, lint, tests (Linux crates, GPU tests on ${VK_ICD_FILENAMES:-the system Vulkan driver})"
cargo fmt --all --check
cargo clippy "${linux_crates[@]}" --all-targets -- -D warnings
cargo test "${linux_crates[@]}"

echo "== Rust: macOS crates type-checked and linted for aarch64-apple-darwin"
rustup target add aarch64-apple-darwin >/dev/null
# objc2's exception helper compiles one Objective-C file that includes no
# headers, so the container's clang can build it for the Mac.
CC_aarch64_apple_darwin=clang \
  CFLAGS_aarch64_apple_darwin="--target=arm64-apple-macos11" \
  AR_aarch64_apple_darwin="$(command -v llvm-ar || ls /usr/bin/llvm-ar-* | head -1)" \
  CARGO_TARGET_DIR="$mac_target_dir" \
  cargo clippy --target aarch64-apple-darwin --workspace --all-targets -- -D warnings

echo "== Python SDK"
(cd sdk/python && uv run --quiet pytest -q)

echo "== Experiments' own tests"
scripts/experiment-tests.sh

echo "== Interface: lint, types, unit tests, end-to-end"
pnpm --dir app/ui install --frozen-lockfile
pnpm --dir app/ui lint
pnpm --dir app/ui typecheck
pnpm --dir app/ui test
SIMLAB_E2E_CHROMIUM="${SIMLAB_E2E_CHROMIUM:-/opt/pw-browsers/chromium}" pnpm --dir app/ui e2e

echo "All off-Mac checks passed. On the Mac: scripts/check.sh --smoke."
