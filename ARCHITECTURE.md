# Architecture

The plan and its reasoning are in [docs/PLAN.md](docs/PLAN.md). This file describes what is built: milestones M0 to M2.

## Big picture

```
 app/ui (React, in the WKWebView)                      experiments/ (folders + manifests)
   │ invoke: list/get/open/pane_rect/pointer/…           ▲ scanned by
   │ events: console, status                            │
   ▼                                                    │
 app/shell  simlab-app (Tauri) ── commands ── AppState ── app/core  simlab-core
   │  main thread: NSView + CAMetalLayer under the web view (native_layer)
   │  compositor thread: wgpu device, draws into the layer ◄── app/render  simlab-render
   │  lab:// protocol: thumbnails                                (shader runtime, blit, capture)
   ▼
 sdk/rust  simlab-sdk: shared IOSurface + Mach rendezvous + protocol (used from M2 for native programs)
```

### Crates and their boundaries

| Crate | Depends on | Why it is separate |
|-------|-----------|--------------------|
| `app/core` (`simlab-core`) | serde, toml, ts-rs | Manifests, the library scan, parameter values. No Tauri or GPU, so it is tested with plain `cargo test` and temp folders. |
| `app/render` (`simlab-render`) | core, sdk, wgpu | Everything GPU that needs no window: the shader runtime, blits, readback, off-screen snapshots. Tests render real shaders off-screen. |
| `app/shell` (`simlab-app`) | core, render, sdk, Tauri, objc2 | The desktop app: window, native layer, compositor thread, commands, events, `lab://`. |
| `sdk/rust` (`simlab-sdk`, imported as `simlab`) | wgpu, objc2, mach2 | What native programs link to; the app uses the same code for the server side. |
| `app/ui` | React, Vite, CodeMirror | The interface. Talks to the core only through `src/core/api.ts`. |

## The native output pane

The page leaves the output pane transparent (`html.native` and the pane's box-shadow trick in `OutputPane.tsx`). A layer-hosting `NSView` with a `CAMetalLayer` is inserted into wry's parent view, ordered below the `WKWebView` (`native_layer.rs`). The interface reports the pane's rectangle (`pane_rect`) on every layout change and `null` when it unmounts, which hides the view.

Coordinates: the page reports CSS pixels from the viewport's top-left. Tauri's default title bar makes the web view full size, and WebKit starts the page below the title bar (`obscuredContentInsets`), so `NativeLayer::page_rect_to_webview` adds that inset before converting to AppKit coordinates. See LEARNINGS.md.

## Native programs

`program.rs` hosts one program at a time: it runs the build (`simlab_core::runner`, own process group, login-shell `PATH`, 10-minute limit), prepares the output, and starts the program with the contract in [docs/native-programs.md](docs/native-programs.md).

| Output | Mechanism | App side |
|--------|-----------|----------|
| `surface` | Two IOSurfaces per generation, handed over by the Mach rendezvous the app registers at startup (`start_rendezvous` in `main.rs`, grant in `AppState::grant`). The program announces finished buffers on stdout. | `Active::Shared`: wraps each generation's surfaces as textures, shows the last finished buffer; a debounced resizer allocates a new generation when the pane changes size. |
| `frames` | A frame file (32-byte header, two RGBA8 buffers) in the temp folder. | `Active::Frames`: reads the announced buffer with `pread` and uploads it. |
| `image` | PNGs in a temp folder. | A poller shows the newest. |

Stdout lines are either protocol messages (to the compositor) or log lines (to the console, budgeted at 200 lines a second). Parameters, pause and pointer input (mapped into the program's pixels) go over stdin. Stopping closes stdin, then SIGTERM and SIGKILL to the process group, off the main thread. Helpers: `sdk/rust` (`Program`, `SharedTarget`), `sdk/python`, `sdk/c`.

## Threads

- **Main thread**: AppKit and WebKit. The native view lives in a main-thread-local slot (`with_layer`); others reach it with `run_on_main_thread`.
- **Compositor thread** (`compositor.rs`): owns the wgpu device and the surface made from the layer. Other threads send it `Command`s over a channel; GPU objects never leave the thread. It blocks on the channel when no pane is visible or a paused pane has nothing new to draw; otherwise FIFO presentation paces it to the display. Occluded windows get no drawables (wgpu checks `occlusionState`), so it sleeps briefly and keeps handling commands.
- **Command workers**: `open_algorithm` and `capture_thumbnail` are async commands that block on the compositor in `spawn_blocking`, never on the main thread.

### Ordering of opens

Opens compile on worker threads, so a slow compile could finish after a newer open. Every open and close takes a number from `AppState::request`; the compositor drops `LoadShader` and `Clear` commands whose number is no longer current.

## The shader runtime (`app/render/src/shader.rs`)

Compilation goes through naga directly (wgpu's `glsl` and `naga-ir` features) so errors carry a location, mapped back past the prelude into the user's file. Pipeline creation runs in a wgpu error scope, so interface mismatches become errors, not panics (devices also log uncaptured errors instead of panicking). The prelude (`prelude.rs`) declares a 320-byte frame block (`frame.rs`) and a params block laid out by `params.rs` with the std140/WGSL rules both languages share. Modes, names and conventions: [docs/shader-runtime.md](docs/shader-runtime.md).

## Data flow

1. The gallery calls `list_experiments`; the core scans `experiments/` (`Library::scan`). Broken manifests become `Issue`s on their card, never a failed scan.
2. Opening an algorithm: the interface calls `open_algorithm`; the shell reads the sources, sends `LoadShader` with the parameter defaults, and emits a console line with the compile result.
3. The interface sends `pane_rect`, `pointer` (drawable pixels), `set_params` (coerced to the specs by the core), `set_paused`, `restart`, `capture_thumbnail`.
4. The compositor emits `status` (state, fps, frame time) twice a second; the shell emits `console` lines.
5. Thumbnails are files in the algorithm folder, served by `lab://localhost/thumbnail/<exp>/<alg>?v=<mtime>`; only files the library knows are served.

## Types across the boundary

Rust types the interface sees derive `ts_rs::TS`. `cargo test` writes them to `app/ui/src/core/bindings/` (configured in `.cargo/config.toml`); commit the regenerated files with the Rust change.

## Developer workflows

- `scripts/dev.sh`: Vite dev server plus `cargo run -p simlab-app` (debug builds load `devUrl`).
- `scripts/run.sh`: release build with the interface bundled (`--features custom-protocol`).
- `scripts/check.sh [--smoke]`: all checks; `--smoke` also runs the desktop app's smoke check.
- `pnpm --dir app/ui dev`: the interface in a browser against the mock core (`src/core/mock.ts`), which records calls on `window.__simlabMock` for Playwright.
- Vite allows one dev server per project; Playwright reuses a running one.
- Reference images and thumbnails: see README.md, Tests.

## Testing layers

| Layer | Where | What it proves |
|-------|-------|----------------|
| Core unit tests | `app/core` | Manifest parsing/validation, library scan, parameter coercion |
| GPU tests | `app/render/tests` | Shaders compile and render as expected; errors map to user lines; seeds match references |
| Shell unit tests | `app/shell` | Thumbnails, `lab://` parsing, request numbering |
| Interface unit tests | `app/ui/src/**/*.test.ts(x)` | Navigation, formatting, controls |
| End-to-end | `app/ui/e2e` | Screens and flows in Chrome against the mock core |
| Runner tests | `app/core/src/runner.rs` | Build output, time limits, crashes, stdin, killing the whole process tree |
| SDK tests | `sdk/rust/tests`, `sdk/python/tests` | Rendezvous with two surfaces; frame files across Rust, Python and C |
| Smoke check | `SIMLAB_SMOKE=1` | The real app: display-rate output, pane alignment by geometry and pixels, input, hiding; then the Rust and Python seeds build, animate and follow forwarded drags |

## The P0 prototype (`prototype/`)

A separate Cargo workspace kept as a record of the experiment that proved the design (native layer under the web view; a separate process rendering into a shared IOSurface). The app's crates grew out of it; it is not built with the workspace.
