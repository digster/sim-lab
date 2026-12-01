# Architecture

The plan and its reasoning are in [docs/PLAN.md](docs/PLAN.md). This file describes what is built: milestones M0 to M3.

## Big picture

```
 app/ui (React, in the WKWebView)                      experiments/ (folders + manifests)
   │ invoke: list/get/open/pane_rect/pointer/save/…      ▲ scanned and watched by
   │ events: console, status, library-changed, recording │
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
| `app/core` (`simlab-core`) | serde, toml, ts-rs, notify | Manifests, the library scan, parameter values, the runner, templates (`scaffold`, `simlab-new`), the folder watcher (`watch`), the ffmpeg encoder (`recording`), source saving. No Tauri or GPU, so it is tested with plain `cargo test` and temp folders. |
| `app/render` (`simlab-render`) | core, sdk, wgpu | Everything GPU that needs no window: the shader runtime, blits, readback (blocking, and the non-blocking `FrameGrabber` for recording), off-screen snapshots. Tests render real shaders off-screen. |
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

## The editing loop

There is one path from an edit to a re-run, whichever editor made it:

1. A file changes: `save_source` writes it (only files the manifest lists, through a temporary file renamed over the original, `simlab_core::source::write_source`), or another editor does.
2. `LibraryWatcher` (`app/core/src/watch.rs`, FSEvents through `notify`) collects a burst of changes until the folder is quiet for 200 ms, ignoring `target/`, `.venv/`, `__pycache__`, `node_modules`, `build/`, `dist/`, `.git` and editor litter.
3. The shell rescans the library and emits `library-changed` with the changed paths and `Library::affected`: the algorithms whose listed files or `algorithm.toml` changed. Lock files, thumbnails and build output never count, so a build cannot re-run the program it builds.
4. Each screen reloads what it shows. The algorithm screen, if its algorithm is affected, calls `open_algorithm` again with the current parameter values and `rerun: true`.
5. For a shader, the compositor replaces the running `ShaderAlgorithm` but keeps the clock and the orbit camera. If the new code does not compile it keeps the old one (`LoadError::Kept`) and the interface shows an error banner over the still-running output. A native program is stopped, rebuilt and restarted.

The code pane keeps unsaved edits as drafts per algorithm for the session (`CodePane.tsx`); text that changes on disk is applied as a minimal CodeMirror change tagged `Transaction.remote`, so it neither moves the cursor nor counts as an edit.

## Snapshots and recording

Both draw the current content again off-screen instead of copying the screen (the drawable is gone once presented, and its size follows the window).

- **Snapshot** (`save_snapshot`): `CompositorHandle::capture` renders at the pane's size and reads back synchronously; saved as PNG.
- **Recording** (`start_recording` / `stop_recording`): after each presented frame that starts a new 1/60 s slot, the compositor draws the same moment (time frozen) into an `OffscreenTarget` of the recording's size (the pane, at most 1920 px on the longer side, even dimensions) and queues a copy in `FrameGrabber`: three staging buffers mapped asynchronously, collected in order on later loop turns, never waited on. Frames go to `VideoEncoder` (`app/core/src/recording.rs`): a writer thread pipes raw BGRA into ffmpeg (VideoToolbox H.264 when the build has it, else libx264, else mpeg4; BT.709 conversion and tags). Its `Pacer` maps frames onto a constant 60 fps by time, repeating a frame across gaps and dropping extras, so a video lasts as long as the recording. When the grabber or the encoder is busy a frame is skipped and the pacer covers it; the display never waits. Stopping finishes ffmpeg on its own thread. The recording ends when the pane goes away.
- Captures go to `captures::dir()`: `SIMLAB_CAPTURES`, `<smoke dir>/captures` during the smoke check, else `~/Pictures/Sim Lab`. `reveal_capture` opens Finder only on files inside it.

The shader runtime keeps two depth buffers (by size, most recent first), because a recording draws a mesh shader at a second size between display frames.

## Scaffold

`simlab_core::scaffold` turns a title into a folder name (`slugify`) and writes a template that runs as created: GLSL or WGSL full-screen shaders, a GLSL mesh, a Rust GPU program (own `[workspace]`, path dependency on `sdk/rust`) or a Python frames program (uv, path dependency on `sdk/python`). SDK paths are relative when the library is inside the repository, absolute otherwise. Used by `create_experiment` / `create_algorithm` (the "New" dialogs) and the `simlab-new` command-line tool; `app/render/tests/templates.rs` compiles and renders the shader templates.

## Threads

- **Main thread**: AppKit and WebKit. The native view lives in a main-thread-local slot (`with_layer`); others reach it with `run_on_main_thread`.
- **Compositor thread** (`compositor.rs`): owns the wgpu device and the surface made from the layer. Other threads send it `Command`s over a channel; GPU objects never leave the thread. It blocks on the channel when no pane is visible or a paused pane has nothing new to draw; otherwise FIFO presentation paces it to the display. Occluded windows get no drawables (wgpu checks `occlusionState`), so it sleeps briefly and keeps handling commands.
- **Command workers**: `open_algorithm`, `capture_thumbnail`, `save_snapshot`, `start_recording`, `stop_recording` and `restart` are async commands that block on the compositor or a process in `spawn_blocking`, never on the main thread.
- **Library watcher** (`library-watcher`): debounces file-system events and runs the rescan and `library-changed` emit.
- **Recording**: `video-encoder` writes frames into ffmpeg; `recording-finish` waits for ffmpeg after a stop, off the compositor thread.

### Ordering of opens

Opens compile on worker threads, so a slow compile could finish after a newer open. Every open and close takes a number from `AppState::request`; the compositor drops `LoadShader` and `Clear` commands whose number is no longer current.

## The shader runtime (`app/render/src/shader.rs`)

Compilation goes through naga directly (wgpu's `glsl` and `naga-ir` features) so errors carry a location, mapped back past the prelude into the user's file. Pipeline creation runs in a wgpu error scope, so interface mismatches become errors, not panics (devices also log uncaptured errors instead of panicking). The prelude (`prelude.rs`) declares a 320-byte frame block (`frame.rs`) and a params block laid out by `params.rs` with the std140/WGSL rules both languages share. Modes, names and conventions: [docs/shader-runtime.md](docs/shader-runtime.md).

## Data flow

1. The gallery calls `list_experiments`; the core scans `experiments/` (`Library::scan`). Broken manifests become `Issue`s on their card, never a failed scan. The overview also lists every algorithm, which the gallery's search covers (`app/ui/src/lib/search.ts`).
2. Opening an algorithm: the interface calls `open_algorithm`; the shell reads the sources, sends `LoadShader` with the parameter defaults, and emits a console line with the compile result.
3. The interface sends `pane_rect`, `pointer` (drawable pixels), `set_params` (coerced to the specs by the core), `set_paused`, `restart`, `capture_thumbnail`, `save_source`, `save_snapshot`, `start_recording` / `stop_recording`.
4. The compositor emits `status` (state, fps, frame time) twice a second, and right away (without a frame rate) when the state changes; the shell emits `console` lines, `library-changed` and `recording`.
5. Thumbnails are files in the algorithm folder, served by `lab://localhost/thumbnail/<exp>/<alg>?v=<mtime>`; only files the library knows are served.

## Types across the boundary

Rust types the interface sees derive `ts_rs::TS`. `cargo test` writes them to `app/ui/src/core/bindings/` (configured in `.cargo/config.toml`); commit the regenerated files with the Rust change.

## Developer workflows

- `scripts/dev.sh`: Vite dev server plus `cargo run -p simlab-app` (debug builds load `devUrl`).
- `scripts/run.sh`: release build with the interface bundled (`--features custom-protocol`).
- `scripts/check.sh [--smoke]`: all checks; `--smoke` also runs the desktop app's smoke check.
- `pnpm --dir app/ui dev`: the interface in a browser against the mock core (`src/core/mock.ts`), which records calls on `window.__simlabMock` for Playwright. `__simlabMock.touch(experiment, algorithm, file, text)` changes a file as another editor would; a shader containing `#error` fails to compile.
- `cargo run -q -p simlab-core --bin simlab-new -- templates`: lists the scaffold's templates (see README.md for creating experiments and algorithms).
- Vite allows one dev server per project; Playwright reuses a running one.
- Reference images and thumbnails: see README.md, Tests.

## Testing layers

| Layer | Where | What it proves |
|-------|-------|----------------|
| Core unit tests | `app/core` | Manifest parsing/validation, library scan, parameter coercion, templates, saving, the watcher (one report per burst), pacing and encoding with the real ffmpeg (skipped without it) |
| GPU tests | `app/render/tests` | Shaders compile and render as expected; errors map to user lines; seeds match references; shader templates render; the grabber returns frames in order |
| Shell unit tests | `app/shell` | Thumbnails, `lab://` parsing, request numbering |
| Interface unit tests | `app/ui/src/**/*.test.ts(x)` | Navigation, formatting, controls, search, minimal editor changes |
| End-to-end | `app/ui/e2e` | Screens and flows in Chrome against the mock core; `lab.spec.ts`: editing and re-runs, outside edits, search, the New dialogs, captures |
| Runner tests | `app/core/src/runner.rs` | Build output, time limits, crashes, stdin, killing the whole process tree |
| SDK tests | `sdk/rust/tests`, `sdk/python/tests` | Rendezvous with two surfaces; frame files across Rust, Python and C |
| Smoke check | `SIMLAB_SMOKE=1` | The real app: display-rate output, pane alignment by geometry and pixels, input, hiding, recording a mesh shader; live editing on a scaffolded experiment (edit on disk, broken edit kept, `save_source`), a recording decoded back to the shader's colour, a snapshot; then the Rust and Python seeds build, animate and follow forwarded drags |

## The P0 prototype (`prototype/`)

A separate Cargo workspace kept as a record of the experiment that proved the design (native layer under the web view; a separate process rendering into a shared IOSurface). The app's crates grew out of it; it is not built with the workspace.
