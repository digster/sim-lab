# Architecture

The planned architecture of the lab is in [`docs/PLAN.md`](docs/PLAN.md) section 7. Only the P0 prototype exists so far, so this file describes the parts of it that the real app is expected to keep. Update it when milestone M0 adds the real `app/` crates.

## P0 prototype (`prototype/`)

A Cargo workspace with three crates:

| Crate | Kind | Role |
|-------|------|------|
| `shared` (`p0-shared`) | library | IOSurface wrapper and wgpu import (`surface.rs`), Mach-port rendezvous (`rendezvous.rs`), JSON-lines control protocol (`protocol.rs`), Metal-only wgpu setup (`gpu.rs`) |
| `app` (`p0-app`) | Tauri 2 binary | Window and web UI (`ui/`), native layer under the web view (`native_layer.rs`), compositor thread (`compositor.rs`), renderer process host (`program.rs`), self-check (`selftest.rs`) and its image captures (`capture.rs`) |
| `renderer` (`p0-renderer`) | binary | Stand-in for a native GPU program: renders into the shared surface |

### Layering inside the window

wry makes the WKWebView a subview of a parent view that fills the window. `native_layer.rs` adds a layer-hosting `NSView` (backed by a `CAMetalLayer`) to the same parent, ordered below the web view. The page keeps `html`, `body` and `#pane` transparent; everything around the pane is painted by the pane's own box-shadow, clipped by its grid cell. Because Tauri's window config sets a background colour, wry turns off the web view's `drawsBackground`, so no private API feature is needed.

### Coordinate spaces

page (CSS px, from the viewport's top-left) → web view (add `obscuredContentInsets`) → parent / window (`convertRect`). All conversions go through `NativeLayer::page_rect_to_webview`. See `LEARNINGS.md` for why.

### Threads and processes

- **Main thread**: AppKit and WebKit. The native view lives in a main-thread-local slot; other threads reach it with `run_on_main_thread`.
- **Compositor thread**: owns the wgpu device and the surface made from the `CAMetalLayer` (`SurfaceTargetUnsafe::CoreAnimationLayer`). FIFO present mode paces it to the display. It reads the layer's size directly, so AppKit autoresizing during a live resize is picked up before the page reports a new rect. Each frame is encoded by one function (`Passes::encode`), so a capture request (`AppState::capture_requests`) re-renders the same frame into an offscreen texture and reads it back.
- **Rendezvous thread**: answers Mach requests with the current IOSurface's port. When the child adopts a surface generation, that generation becomes the one the compositor shows.
- **Surface-resizer thread**: reallocates the IOSurface 120 ms after the pane stops changing size, then tells the child on stdin.
- **Renderer process**: its own wgpu device. It wraps the IOSurface as a render target and waits for its GPU work each frame.

### Data flow

1. The page reports the pane rect (`pane_rect` command) on every layout change. The main thread moves the native view; the program host requests a matching surface size.
2. Pointer events over the pane go through the `pointer` command to both the compositor (drawable pixels) and the renderer (surface pixels, JSON line on stdin).
3. The renderer acknowledges pointer events on stdout. Non-JSON stdout and all stderr are logged as `renderer` lines.

### Developer workflow

- `cargo build --workspace` before `cargo run -p p0-app`: the app starts `p0-renderer` from the same target folder, and `cargo run` alone does not build it.
- `P0_SELFTEST=1 P0_SELFTEST_EXIT=1 cargo run -p p0-app` checks the four P0 criteria against the live window (see `prototype/README.md`).
