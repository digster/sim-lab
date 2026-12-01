# Learnings

Things this codebase has taught us that are easy to get wrong.

## Web page coordinates are not web view coordinates (macOS 26+)

Tauri's default title bar style (`Visible`) turns on `NSFullSizeContentViewWindowMask`, so the WKWebView extends under the title bar. Since macOS 26, WebKit then starts the page viewport below the title bar and reports the gap as `WKWebView.obscuredContentInsets` (32 pt on the owner's Mac). A rect from `getBoundingClientRect()` must have that inset added before it is used as a web view (AppKit) rect.

Symptom when forgotten: a native layer placed from DOM coordinates sits exactly one title-bar height too high, while every check that compares "native frame" with "DOM rect" still passes, because both share the same wrong origin. Only a test that crosses the boundary catches it: click a known point on the native layer and read where the page says the click landed. See `prototype/app/src/native_layer.rs` (`viewport_origin`) and the pointer checks in `prototype/app/src/selftest.rs`.

## A render loop on a hidden window blocks forever

wgpu's Metal backend sets `CAMetalLayer.allowsNextDrawableTimeout = false`. When the window is not visible (screen locked, display asleep, another Space), `Surface::get_current_texture` waits indefinitely, and WebKit also stops delivering input. Pause rendering when `NSWindow.occlusionState` loses `Visible`, and make GUI self-checks refuse to run in that state instead of reporting failures.

## Screen captures need permission

`screencapture -l <window>` fails with "could not create image from window" unless the launching app has Screen Recording permission. Detect it with `CGPreflightScreenCaptureAccess()` (never prompts) and treat visual checks as skipped, not failed.

## Mach rendezvous names

`bootstrap_check_in` with a fresh, per-process name works for unprivileged, non-launchd processes (it is what Chromium's `MachPortRendezvousServer` does). Include the PID in the name so two app instances do not collide.
