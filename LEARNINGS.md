# Learnings

Things this codebase has taught us that are easy to get wrong.

## Web page coordinates are not web view coordinates (macOS 26+)

Tauri's default title bar style (`Visible`) turns on `NSFullSizeContentViewWindowMask`, so the WKWebView extends under the title bar. Since macOS 26, WebKit then starts the page viewport below the title bar and reports the gap as `WKWebView.obscuredContentInsets` (32 pt on the owner's Mac). A rect from `getBoundingClientRect()` must have that inset added before it is used as a web view (AppKit) rect.

Symptom when forgotten: a native layer placed from DOM coordinates sits exactly one title-bar height too high, while every check that compares "native frame" with "DOM rect" still passes, because both share the same wrong origin. Only a test that crosses the boundary catches it: click a known point on the native layer and read where the page says the click landed. See `prototype/app/src/native_layer.rs` (`viewport_origin`) and the pointer checks in `prototype/app/src/selftest.rs`.

## A render loop on a hidden window blocks forever

wgpu's Metal backend sets `CAMetalLayer.allowsNextDrawableTimeout = false`. When the window is not visible (screen locked, display asleep, another Space), `Surface::get_current_texture` waits indefinitely, and WebKit also stops delivering input. Pause rendering when `NSWindow.occlusionState` loses `Visible`, and make GUI self-checks refuse to run in that state instead of reporting failures.

## Check visuals without Screen Recording permission

`screencapture -l <window>` fails ("could not create image from window") unless the launching app has Screen Recording permission. Don't depend on it: capture each layer from its owner instead. The compositor re-renders its frame offscreen and reads it back; WebKit's `takeSnapshot` renders the page. Composite them yourself. See `prototype/app/src/capture.rs`.

## WebKit snapshots are in page coordinates, whatever their size

With an obscured inset (the title bar, see above), `takeSnapshotWithConfiguration(nil)` returns an image the size of the whole web view, yet draws the page viewport from the image's top edge and leaves the inset as transparent rows at the bottom. Inferring the coordinate space from the image size puts everything one inset off. Place the snapshot at the viewport origin.

## Activation is cooperative (macOS 14+)

While the user is working in another app, `NSApplication.activate()` is declined. A test window can then sit behind the user's window, get its drawables throttled (single-digit fps), and have synthetic clicks via `NSWindow.sendEvent` spent on activation instead of reaching WebKit. For automated GUI checks: raise the window to the floating level without activating, gate on a measured frame rate, and when the app is inactive deliver mouse events straight to the web view's `mouseDown:` / `mouseDragged:` / `mouseUp:`.

## Mach rendezvous names

`bootstrap_check_in` with a fresh, per-process name works for unprivileged, non-launchd processes (it is what Chromium's `MachPortRendezvousServer` does). Include the PID in the name so two app instances do not collide.
