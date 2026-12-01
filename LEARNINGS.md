# Learnings

Things this codebase has taught us that are easy to get wrong.

## Web page coordinates are not web view coordinates (macOS 26+)

Tauri's default title bar style (`Visible`) turns on `NSFullSizeContentViewWindowMask`, so the WKWebView extends under the title bar. Since macOS 26, WebKit then starts the page viewport below the title bar and reports the gap as `WKWebView.obscuredContentInsets` (32 pt on the owner's Mac). A rect from `getBoundingClientRect()` must have that inset added before it is used as a web view (AppKit) rect.

Symptom when forgotten: a native layer placed from DOM coordinates sits exactly one title-bar height too high, while every check that compares "native frame" with "DOM rect" still passes, because both share the same wrong origin. Only a test that crosses the boundary catches it: click a known point on the native layer and read where the page says the click landed. See `prototype/app/src/native_layer.rs` (`viewport_origin`) and the pointer checks in `prototype/app/src/selftest.rs`.

## A hidden window gets no drawables

When the window is not visible (screen locked, display asleep, another Space, fully covered), Core Animation hands out no drawables and WebKit stops delivering input. wgpu 30 checks `NSWindow.occlusionState` before asking for one and returns `Occluded`, so the render loop does not hang, but it produces nothing: sleep briefly and keep handling commands. GUI self-checks must refuse to run in that state rather than report failures. (P0's notes said the loop blocks forever; reading wgpu-hal showed the occlusion check.)

## Check visuals without Screen Recording permission

`screencapture -l <window>` fails ("could not create image from window") unless the launching app has Screen Recording permission. Don't depend on it: capture each layer from its owner instead. The compositor re-renders its frame offscreen and reads it back; WebKit's `takeSnapshot` renders the page. Composite them yourself. See `prototype/app/src/capture.rs`.

## WebKit snapshots are in page coordinates, whatever their size

With an obscured inset (the title bar, see above), `takeSnapshotWithConfiguration(nil)` returns an image the size of the whole web view, yet draws the page viewport from the image's top edge and leaves the inset as transparent rows at the bottom. Inferring the coordinate space from the image size puts everything one inset off. Place the snapshot at the viewport origin.

## Activation is cooperative (macOS 14+)

While the user is working in another app, `NSApplication.activate()` is declined. A test window can then sit behind the user's window, get its drawables throttled (single-digit fps), and have synthetic clicks via `NSWindow.sendEvent` spent on activation instead of reaching WebKit. For automated GUI checks: raise the window to the floating level without activating, gate on a measured frame rate, and when the app is inactive deliver mouse events straight to the web view's `mouseDown:` / `mouseDragged:` / `mouseUp:`.

## Mach rendezvous names

`bootstrap_check_in` with a fresh, per-process name works for unprivileged, non-launchd processes (it is what Chromium's `MachPortRendezvousServer` does). Include the PID in the name so two app instances do not collide.

## Scroll methods return Promises in current browsers

`element.scrollIntoView()` (and other scroll methods) now return a Promise in Chrome. An expression-bodied React effect such as `useEffect(() => el.scrollIntoView(), [x])` then returns that Promise as its "cleanup", and React throws `destroy is not a function` when the component unmounts, blanking the screen. Give effects block bodies.

## WebKit takes PointerEvent.buttons from the hardware

In WKWebView, `buttons` on pointer events comes from the real mouse state (`NSEvent.pressedMouseButtons`), not from the event. Programmatic drags (tests, accessibility tools) arrive with `buttons = 0`. Track the pressed state from `down`/`up`/`leave` events instead (see `pointer_input` in the compositor).

## Vite allows one dev server per project

Vite 8 refuses to start a second dev server for the same project ("Found another Vite dev process"). Playwright's `webServer` therefore reuses the running `pnpm dev` (`reuseExistingServer`) on the same port instead of starting its own.

## Playwright matches accessible names by substring

`getByRole("region", { name: "Output" })` also matches "Output section". Use `exact: true` when names share a prefix.

## glam 0.34 moved its camera functions

`Mat4::look_at_rh` and `Mat4::perspective_rh` are gone. Use `glam::camera::rh::view::look_at_mat4` and a projection from `glam::camera::rh::proj::<api>`. wgpu's clip space (Y up, depth 0..1) is glam's `directx` convention, not `vulkan` (Y down).

## TypeScript integers from Rust

ts-rs maps `i64`/`u64` to `bigint`, but JSON carries plain numbers. Annotate such fields `#[ts(type = "number")]`.
