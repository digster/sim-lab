# Architecture

The plan and its reasoning are in [docs/PLAN.md](docs/PLAN.md). This file describes what is built: milestones M0 to M4 and the pieces completed after them.

## Big picture

```
 app/ui (React, in the WKWebView)                      experiments/ (folders + manifests)
   │ invoke: list/get/open/pane_rect/pointer/save/…      ▲ scanned and watched by
   │ events: console, status, library-changed, recording │
   ▼                                                    │
 app/shell  simlab-app (Tauri) ── commands ── AppState ── app/core  simlab-core
   │  main thread: NSView + CAMetalLayer under the web view (native_layer)
   │  compositor thread: wgpu device, draws into the layer ◄── app/render  simlab-render
   │  lab:// protocol: thumbnails, sketch files, README images   (shader runtime, blit, capture)
   ▼
 sdk/rust  simlab-sdk: shared IOSurface + Mach rendezvous + protocol (used from M2 for native programs)
```

### Crates and their boundaries

| Crate | Depends on | Why it is separate |
|-------|-----------|--------------------|
| `app/core` (`simlab-core`) | serde, toml, toml_edit, ts-rs, notify, pulldown-cmark, oxc | Manifests, the library scan, the gallery's folders (`folders`, `folders.toml`), parameter values, the runner, templates (`scaffold`, `simlab-new`), the folder watcher (`watch`), the ffmpeg encoder (`recording`), source saving, README rendering (`readme`), TypeScript stripping (`typescript`). No Tauri or GPU, so it is tested with plain `cargo test` and temp folders. |
| `app/render` (`simlab-render`) | core, sdk, wgpu | Everything GPU that needs no window: the shader runtime, blits, readback (blocking, and the non-blocking `FrameGrabber` for recording), off-screen snapshots. Tests render real shaders off-screen. |
| `app/shell` (`simlab-app`) | core, render, sdk, Tauri, objc2 | The desktop app: window, native layer, compositor thread, commands, events, `lab://`. |
| `sdk/rust` (`simlab-sdk`, imported as `simlab`) | wgpu, objc2, mach2 | What native programs link to; the app uses the same code for the server side. |
| `app/ui` | React, Vite, CodeMirror | The interface. Talks to the core only through `src/core/api.ts`. |

## The native output pane

The page leaves the output pane transparent (`html.native` and the pane's box-shadow trick in `OutputPane.tsx`). A layer-hosting `NSView` with a `CAMetalLayer` is inserted into wry's parent view, ordered below the `WKWebView` (`native_layer.rs`). The interface reports the pane's rectangle (`pane_rect`) whenever it changes size or moves, and `null` when it unmounts, which hides the view. Sizes come from a `ResizeObserver`; moves (which no `ResizeObserver` reports) from `watchMoves.ts`, an `IntersectionObserver` whose root margin shrinks the viewport to the pane's own rectangle, so any shift of a pixel drops its visible share below 1 and the observer fires.

Coordinates: the page reports CSS pixels from the viewport's top-left. Tauri's default title bar makes the web view full size, and WebKit starts the page below the title bar (`obscuredContentInsets`), so `NativeLayer::page_rect_to_webview` adds that inset before converting to AppKit coordinates. See LEARNINGS.md.

Nothing may be painted behind a pane: a background on any ancestor fills the cut-out and hides the layer, which only a pixel check notices (the comparison's column divider is drawn in the gap for this reason).

## Output slots

Everything about an output lives in a slot (`state::Slot`, `SLOTS = 2`): slot 0 is the algorithm screen's pane, slot 1 a comparison's second pane. Each slot has its own native view and `CAMetalLayer`, its own wgpu surface and content in the compositor (one device for both), its own request numbering, status, program host, shared-surface grant and rendezvous name (`dev.simlab.surface.<pid>` and `….1`), so a shader, a native program or a web sketch can sit in either. Commands that act on an output take an optional `slot` (default 0); `console` and `status` events carry theirs. Thumbnails, snapshots and recordings are of slot 0.

In the interface, `useOutput(core, slot, …)` (`app/ui/src/screens/useOutput.tsx`) is one output's logic; the algorithm screen uses one, or two side by side when the route has `compare`. Linked cameras send a pointer event to both slots; the comparison's panes are kept exactly the same size so the same pixels mean the same place.

## The web runtime

A `web` algorithm runs in the interface, not the core. Its entry is the first `.js`, `.mjs`, `.ts` or `.mts` file. `open_algorithm` records it as open, tells the compositor to step aside (`ShowExternal`: draw nothing, report no status) and returns the entry module. `WebSketch` makes a fresh `<canvas>` per run, hands it to a module worker (`app/ui/src/web/sketch-worker.ts`) as an `OffscreenCanvas`, and the worker imports the sketch from `lab://localhost/web/<exp>/<alg>/<file>` (listed files only, CORS allowed, never cached; relative imports land there too). The worker runs the frame loop, captures `console`, locates errors in the sketch's files (`web/locate.ts`) and measures frame rate; the interface sends those to the core (`web_status`, `web_console`), which emits them like any output's, so status and logs have one path and the smoke check can see them. Thumbnails and snapshots of a sketch send the canvas as PNG in the raw request body. Contract: [docs/web-runtime.md](docs/web-runtime.md).

TypeScript files are turned into JavaScript as the `lab://` route serves them (`simlab_core::typescript`, oxc): types are stripped, not checked, and the output carries an inline source map. A file that does not parse is served as a module that throws a `SketchCompileError` with `file:line:column`; for runtime errors in a `.ts` file, the worker fetches the served module and maps the stack position through its source map (`web/sourcemap.ts`, `web/locate.ts`). `sdk/web/simlab.d.ts` declares the sketch types for editors.

## Native programs

`program.rs` hosts one program per output slot: it runs the build (`simlab_core::runner`, own process group, login-shell `PATH`, 10-minute limit), prepares the output, and starts the program with the contract in [docs/native-programs.md](docs/native-programs.md).

| Output | Mechanism | App side |
|--------|-----------|----------|
| `surface` | Two IOSurfaces per generation, handed over by the Mach rendezvous the app registers at startup, one name per slot (`start_rendezvous` in `main.rs`, grant in `Slot::grant`). The program announces finished buffers on stdout. | `Active::Shared`: wraps each generation's surfaces as textures, shows the last finished buffer; a debounced resizer allocates a new generation when the pane changes size. |
| `frames` | A frame file (32-byte header, two RGBA8 buffers) in the temp folder. | `Active::Frames`: reads the announced buffer with `pread` and uploads it. |
| `image` | PNGs in a temp folder. | A poller shows the newest. |
| `video` | Clips in a temp folder (the Python helper writes `.partial`, then renames). | A player thread (`spawn_video_player`) plays the newest clip once its size stops changing: `simlab_core::playback` probes it and decodes RGBA frames on an endless loop with ffmpeg; frames are paced to the clip's rate, stop while paused, and go to `Active::Video` as `VideoFrame`s. The status is `Rendering` until the first one. |

Temp paths carry the slot and the request number (slots number requests on their own). Builds of one folder take turns (`build_lock`), and an open replaced while waiting skips its build, so two opens close together never run `uv sync` or `cargo build` in one folder at once. Restart passes the current parameter values in `SIMLAB_PARAMS`.

### Keys

The output pane is focusable; while it has focus it forwards `keydown`/`keyup` (not ⌘ shortcuts, Tab or Escape) and releases held keys on blur. The `key` command sends them to the slot's native program (`{"type":"key",…}` on stdin; the SDKs track held keys), or to the compositor, which keeps a 128-bit set of held key codes (`simlab_render::Keys`, classic keyCode numbers via `key_code`) in the shader's frame block (`keyDown` / `key_down`). Web sketches get them in their worker (`key(event, lab)`, `lab.keys`). Linked comparisons send keys to both outputs.

Stdout lines are either protocol messages (to the compositor) or log lines (to the console, budgeted at 200 lines a second). Parameters, pause and pointer input (mapped into the program's pixels) go over stdin. Stopping closes stdin, then SIGTERM and SIGKILL to the process group, off the main thread. Helpers: `sdk/rust` (`Program`, `SharedTarget`), `sdk/python`, `sdk/c`.

## The editing loop

There is one path from an edit to a re-run, whichever editor made it:

1. A file changes: `save_source` writes it (only files the manifest lists, through a temporary file renamed over the original, `simlab_core::source::write_source`), or another editor does.
2. `LibraryWatcher` (`app/core/src/watch.rs`, FSEvents through `notify`) collects a burst of changes until the folder is quiet for 200 ms, ignoring `target/`, `.venv/`, `__pycache__`, `node_modules`, `build/`, `dist/`, `.git` and editor litter.
3. The shell rescans the library and emits `library-changed` with the changed paths and `Library::affected`: the algorithms whose listed files or `algorithm.toml` changed. Lock files, thumbnails and build output never count, so a build cannot re-run the program it builds.
4. Each screen reloads what it shows. The algorithm screen, if its algorithm is affected, calls `open_algorithm` again with the current parameter values and `rerun: true`.
5. For a shader, the compositor replaces the running `ShaderAlgorithm` but keeps the clock and the orbit camera. If the new code does not compile it keeps the old one (`LoadError::Kept`) and the interface shows an error banner over the still-running output. A native program is stopped, rebuilt and restarted.

The code pane keeps unsaved edits as drafts per algorithm for the session (`CodePane.tsx`); text that changes on disk is applied as a minimal CodeMirror change tagged `Transaction.remote`, so it neither moves the cursor nor counts as an edit.

A `README.md` is not code: `Library::affected` ignores it (it is not in the manifest's `files`), so an edit to it re-runs nothing. `useOutput` sees its path in `library-changed` and only reloads the algorithm's detail, which carries the rendered README.

## Parameters and presets

`[[params]]` are typed specs (`manifest::ParamSpec`: float, int, bool, color, choice). Values cross every boundary as untagged JSON (`params::ParamValue`: bool, number, text), and the core coerces whatever arrives to the specs (`resolve`: clamped, rounded, unknown options and bad colours replaced by the default), so the interface, `SIMLAB_PARAMS` and the shader uniforms never see an invalid value. A `choice` is its option's text everywhere except in shaders, where `ParamsLayout::pack` writes the option's index into an `int`. `[[presets]]` are validated against the specs (each value must already fit) and sent in `AlgorithmDetail.presets`; the interface applies one as a merge into the current values (`useOutput.applyPreset`) and shows which preset the values match (`lib/format.ts`, `activePreset`), so the core needs no preset command.

## Shared files

An experiment's `shared/` folder holds files several of its algorithms use; an algorithm lists one as `../shared/<path>` (`manifest::shared_path`, `is_listable`; anything else must stay inside the algorithm's folder). Every place that maps a listed name to a file goes through those rules:

- reading and saving: `dir.join(name)` reaches the shared folder, and `write_source` accepts only listed, listable names;
- the watcher: `Algorithm::library_path` turns `../shared/grid.ts` into `<experiment>/shared/grid.ts`, so `Library::affected` re-runs every algorithm listing it;
- sketches: a relative import resolves to `lab://localhost/web/<experiment>/shared/<path>`, served by `Library::web_file` only when some algorithm of the experiment lists it; `web/locate.ts` reports errors there as `../shared/<path>`; the entry module is never a shared file (`manifest::web_entry`);
- shaders: `.glsl` files are libraries put in front of each GLSL stage, and all `.wgsl` files join into one module. `prelude::Prelude` keeps a segment per file, so `CompileError` names the file and its own line;
- the interface labels the tab `shared/<path>` (`tabLabel`), and README links to `../shared/...` open that tab.

`shared` is reserved: an algorithm folder of that name gets an error issue, and the scaffold refuses the title.

## Gallery folders

`experiments/folders.toml` groups experiments into folders on the gallery's first page (reference: [docs/manifest.md](docs/manifest.md#folderstoml)). A folder is a view over the library, not a directory: experiment folders stay directly under the root, so experiment ids (which are folder names), `lab://` routes, relative paths in the experiments (`../../sdk` in `Cargo.toml` and `pyproject.toml`, sketch imports, README links between experiments), the test globs and tour names are the same whichever folder an experiment is in. Moving experiments into real subfolders would have rewritten all of those.

- **Reading** (`simlab_core::folders`): `Library::scan` loads the file after the experiments and resolves it against their ids (`Folders::resolve`). As everywhere in the library, a problem never hides the rest: a file that does not parse becomes one issue (`LibraryOverview.folderIssues`, shown under the gallery's heading) and every experiment shows on its own; an unknown experiment, one listed twice, or one an earlier folder already has is a warning on the folder (the first folder keeps it); an empty or repeated `id` drops that folder with an error. Each `Experiment` carries its `FolderRef`, so `ExperimentSummary.folder` gives breadcrumbs and search labels without another call.
- **Summaries**: `Library::folder_summaries` in the file's order, each with the covers of its first experiments that have one (`MAX_COVERS` = 4) for the card's mosaic (`FolderMosaic` in `components/cards.tsx`: 2 × 2, three with the first at full height, two side by side, one alone).
- **Writing**: `create_folder`, `update_folder`, `delete_folder` and `place_experiment` edit the file with `toml_edit` and replace it atomically (temporary file renamed over it, which the watcher ignores). Choosing an experiment for a folder takes it out of any other, so the invariant "one folder at most" holds after any edit through the app. A file with errors is refused rather than rewritten. toml_edit keeps a comment with the item after it, so the file's opening comment belongs to the first folder's table: `FoldersDocument::remove` keeps whatever is before that table's last blank line when the first folder goes, and a file left with only comments holds them as `header` until a folder can carry them again (see LEARNINGS.md).
- **Commands**: `create_folder`, `update_folder`, `delete_folder`, and `create_experiment` with an optional `folder` (checked before anything is created). Each rescans at once, like `create_experiment`, so the interface can navigate straight to the result; the watcher then reports `folders.toml` like any other file.
- **Interface**: the `folder` route (`screens/FolderScreen.tsx`) reads the library overview, as the gallery does, rather than a command of its own. `lib/search.ts` decides what the first page shows: browsing, every folder then the experiments in none (an experiment whose folder is missing from the overview shows on its own rather than nowhere); searching or filtering, every matching experiment wherever it is filed, labelled with its folder, plus folders whose own title or description match the query (never for a tag alone: folders have no tags). `FolderDialog` (New folder, Edit folder) keeps its list in a fixed order while open (this folder's experiments, then the rest by title) and appends ticked experiments, so the order ticked is the order shown.
- **Smoke check and tour**: they open experiments from the gallery as a person would, so `smoke::open_experiment` clicks the folder's card first (`Open folder <title>`) when the experiment is in one.

## READMEs in the app

Every experiment and algorithm folder has a `README.md` explainer (rule in CLAUDE.md). The core renders it when it reads the folder's detail (`simlab_core::readme`, pulldown-cmark with GitHub's extensions) and sends HTML in `ExperimentDetail.readme` / `AlgorithmDetail.readme`. Rendering in the core keeps Markdown out of the interface's bundle and makes the HTML safe at the source: raw HTML in a README becomes text, and `javascript:`, `data:` and `vbscript:` link and image URLs are dropped, so the interface can insert it as it is.

- `components/Readme.tsx` inserts the HTML. Before that, in a `<template>` (which loads nothing), relative images are pointed at `lab://localhost/docs/<exp>/<path>`, a route that serves only image files inside the experiment's folder.
- Links stay relative, as on GitHub, and resolve at click time (`lib/readmeLinks.ts`) against the README's folder as path segments from the library root: another README or folder becomes navigation (an algorithm or experiment route; folders that are not algorithms of the experiment are ignored), a source file becomes its tab (the algorithm route's `file`, or a tab switch within the same algorithm), `http(s)` links go to `open_external` (the system browser; other schemes are refused), anything else does nothing.
- The code pane's **About** tab comes first when there is a README. Which kind of tab an algorithm opens on is a session preference in `CodePane.tsx` (`preferAbout`): set by picking a tab by hand when there was a README to choose, not by following a link.

## Snapshots and recording

Both draw the current content again off-screen instead of copying the screen (the drawable is gone once presented, and its size follows the window).

- **Snapshot** (`save_snapshot`): `CompositorHandle::capture` renders at the pane's size and reads back synchronously; saved as PNG.
- **Recording** (`start_recording` / `stop_recording`): after each presented frame that starts a new 1/60 s slot, the compositor draws the same moment (time frozen) into an `OffscreenTarget` of the recording's size (the pane, at most 1920 px on the longer side, even dimensions) and queues a copy in `FrameGrabber`: three staging buffers mapped asynchronously, collected in order on later loop turns, never waited on. Frames go to `VideoEncoder` (`app/core/src/recording.rs`): a writer thread pipes raw BGRA into ffmpeg (VideoToolbox H.264 when the build has it, else libx264, else mpeg4; BT.709 conversion and tags). Its `Pacer` maps frames onto a constant 60 fps by time, repeating a frame across gaps and dropping extras, so a video lasts as long as the recording. When the grabber or the encoder is busy a frame is skipped and the pacer covers it; the display never waits. Stopping finishes ffmpeg on its own thread. The recording ends when the pane goes away.
- Captures go to `captures::dir()`: `SIMLAB_CAPTURES`, `<smoke dir>/captures` during the smoke check, else `~/Pictures/Sim Lab`. `reveal_capture` opens Finder only on files inside it.

The shader runtime keeps two depth buffers (by size, most recent first), because a recording draws a mesh shader at a second size between display frames.

## Scaffold

`simlab_core::scaffold` turns a title into a folder name (`slugify`) and writes a template that runs as created: GLSL or WGSL full-screen shaders, a GLSL mesh, a Rust GPU program (own `[workspace]`, path dependency on `sdk/rust`) or a Python frames program (uv, path dependency on `sdk/python`). SDK paths are relative when the library is inside the repository, absolute otherwise. Used by `create_experiment` / `create_algorithm` (the "New" dialogs) and the `simlab-new` command-line tool; `app/render/tests/templates.rs` compiles and renders the shader templates.

## Threads

- **Main thread**: AppKit and WebKit. The native views live in a main-thread-local list (`with_slot_layer`); others reach them with `run_on_main_thread`.
- **Compositor thread** (`compositor.rs`): owns the wgpu device and one surface per slot's layer; each turn it presents every slot with something to draw. Other threads send it `Command`s over a channel; GPU objects never leave the thread. It blocks on the channel when no pane is visible or a paused pane has nothing new to draw; otherwise FIFO presentation paces it to the display. Occluded windows get no drawables (wgpu checks `occlusionState`), so it sleeps briefly and keeps handling commands.
- **Command workers**: `open_algorithm`, `capture_thumbnail`, `save_snapshot`, `start_recording`, `stop_recording` and `restart` are async commands that block on the compositor or a process in `spawn_blocking`, never on the main thread.
- **Library watcher** (`library-watcher`): debounces file-system events and runs the rescan and `library-changed` emit.
- **Recording**: `video-encoder` writes frames into ffmpeg; `recording-finish` waits for ffmpeg after a stop, off the compositor thread.
- **Rendezvous** (`rendezvous-0`, `rendezvous-1`): answer native programs' requests for their slot's shared surfaces.
- **Sketch workers** (in the web view): one per running web sketch.

### Ordering of opens

Opens compile on worker threads, so a slow compile could finish after a newer open. Every open and close takes a number from its slot's `request`; the compositor drops `LoadShader`, `Clear` and program commands whose number is no longer current for their slot.

## The shader runtime (`app/render/src/shader.rs`)

**Buffers** (`[[shader.buffers]]`) give a shader state between frames. Each `Buffer` owns two textures (ping-pong: a run reads `images[current]` through group 1 and draws the other), a pipeline using the `vs_fullscreen_texel` vertex stage, and a uniform buffer with one frame-block slot per step, bound with a dynamic offset so every step sees its own `iStep` and the buffer's own size and pointer. Group 1 holds every buffer's current image and sampler; its bind groups are cached by which image of each buffer is current. `update` plans (`plan_steps`): steps run only when the frame number grows, so the compositor's captures and recordings, which redraw a frame with time frozen at another size, neither step nor resize anything; resets (open, Restart via `ShaderAlgorithm::restart`, resize while running, `reset_on`) clear the buffers and run one step even when paused. `encode` allocates, clears, runs the steps, then the image pass. GLSL buffer passes define `fragCoord` as `gl_FragCoord`, so rows are stored in fragCoord order and sampling at `fragCoord / iResolution.xy` reads back the same texel in every pass (ShaderToy semantics); WGSL keeps its top-left origin throughout. `snapshot::render_shader` runs a stateful shader frame by frame from the start.

**Pictures** (`[[shader.textures]]`, `app/render/src/textures.rs`) share group 1 with the buffers, numbered after them, and are declared in the prelude exactly as buffers are (the prelude gets one list of names). The shell reads the PNGs off the compositor thread (`textures::load_images` in `open_algorithm`) and sends them with `LoadShader`; `ShaderAlgorithm::set_images` uploads each with a CPU-built mip chain (averaged in linear light) and rows bottom first for GLSL, so both languages see them upright in their buffer conventions. Until then a compiled shader samples 1×1 placeholders. `AlgorithmManifest::watched_files` (the listed files plus the pictures) is what `Library::affected` watches, so a new PNG re-runs the algorithm without being a code tab.

Pointer input reaches a shader through two methods, `ShaderAlgorithm::drag` and `wheel`: they orbit the camera (`OrbitCamera`), or, with `[shader] plane` in full-screen mode, pan and zoom a `PlaneView` around the pointer (both in `frame.rs`; the plane is in the frame block, read by `planePoint` / `plane_point`). The compositor passes drawable pixels and the layer's size; `keep_view` carries both views over a re-run. `OpenResult.pan` tells the interface which hint to show.

Compilation goes through naga directly (wgpu's `glsl` and `naga-ir` features) so errors carry a location, mapped back past the prelude into the user's file. Pipeline creation runs in a wgpu error scope, so interface mismatches become errors, not panics (devices also log uncaptured errors instead of panicking). The prelude (`prelude.rs`) declares a 352-byte frame block (`frame.rs`) and a params block laid out by `params.rs` with the std140/WGSL rules both languages share. Modes, names and conventions: [docs/shader-runtime.md](docs/shader-runtime.md).

## Data flow

1. The gallery calls `list_experiments`; the core scans `experiments/` (`Library::scan`) and reads `folders.toml`. Broken manifests become `Issue`s on their card, never a failed scan. The overview also lists the folders and every algorithm, which the gallery's search covers (`app/ui/src/lib/search.ts`).
2. Opening an algorithm: the interface calls `open_algorithm` (with a slot); the shell reads the sources, sends `LoadShader` with the parameter values, and emits a console line with the compile result. Native programs build and start; web sketches start in the interface.
3. The interface sends `pane_rect`, `pointer` (drawable pixels), `set_params` (coerced to the specs by the core), `set_paused`, `restart`, `capture_thumbnail`, `save_source`, `save_snapshot`, `start_recording` / `stop_recording`.
4. The compositor emits `status` (state, fps, frame time) twice a second, and right away (without a frame rate) when the state changes; the shell emits `console` lines, `library-changed` and `recording`.
5. Thumbnails are files in the algorithm folder, served by `lab://localhost/thumbnail/<exp>/<alg>?v=<mtime>`; only files the library knows are served. README images come from `lab://localhost/docs/<exp>/<path>` (images inside the experiment folder only).

## Types across the boundary

Rust types the interface sees derive `ts_rs::TS`. `cargo test` writes them to `app/ui/src/core/bindings/` (configured in `.cargo/config.toml`); commit the regenerated files with the Rust change.

## Developer workflows

- `scripts/dev.sh`: Vite dev server plus `cargo run -p simlab-app` (debug builds load `devUrl`).
- `scripts/run.sh`: release build with the interface bundled (`--features custom-protocol`).
- `scripts/check.sh [--smoke]`: all checks; `--smoke` also runs the desktop app's smoke check.
- `scripts/headless/`: run one experiment without the app and save a PNG: shaders through the thumbnails example with changed parameters (`variant.py`), native programs as the app runs them (`run_native.py`), web sketches in the app's own worker in Chromium (`sketch.mjs` with `serve_lab.mjs`). `cargo run -p simlab-render --example thumbnails -- --only <exp>[/<alg>] --time <s>` renders shader thumbnails.
- `scripts/tour.sh [selection]` (or `check.sh --tour`): the library tour, `SIMLAB_SMOKE_TOUR` (`app/shell/src/tour.rs`). It shares the smoke check's helpers (`smoke.rs`: `Report`, `click`, `capture_output`, `new_capture`, `wait_until`, ...), clears slot 0's last status before each open so the previous algorithm's report cannot count, and waits per runtime (30 s for a shader, 10 minutes for a first native build, 15 for a still or a clip).
- `scripts/check-cloud.sh`: the checks that run in a Linux container. `simlab-sdk` compiles its IOSurface, rendezvous and program modules on macOS only (`#[cfg(target_os = "macos")]`, Mac-only dependencies under a target table), so `simlab-core`, `simlab-render` and `simlab-sdk` build and test on Linux; `Gpu::new_headless` uses Vulkan there (SwiftShader, through `VK_ICD_FILENAMES`). The Mac crates are type-checked and linted with `--target aarch64-apple-darwin` (clang builds objc2's one Objective-C file). Reference images are compared on any GPU but written only on a Mac. Off a Mac, the few shaders that cannot match Metal on another GPU (`OFF_METAL` in `app/render/tests/seed_shaders.rs`: hashes and turbulence that amplify rounding, see LEARNINGS.md) are compared at a wider tolerance or only checked for a non-blank image; on a Mac every shader is compared at 1.5. The test checks every shader before failing, and writes `<reference>.actual.png` (git-ignored) beside each mismatch. `SIMLAB_E2E_CHROMIUM` runs the end-to-end tests on a Chromium binary instead of Chrome.
- `pnpm --dir app/ui dev`: the interface in a browser against the mock core (`src/core/mock.ts`), which records calls on `window.__simlabMock` for Playwright. `__simlabMock.touch(experiment, algorithm, file, text)` changes a file as another editor would (for `README.md`, the text is the rendered HTML, and nothing is affected); a shader containing `#error` fails to compile.
- `cargo run -q -p simlab-core --bin simlab-new -- templates`: lists the scaffold's templates (see README.md for creating experiments and algorithms).
- `scripts/package.sh [--smoke]`: the `.app` and `.dmg`, built by the Tauri CLI (`app/ui`'s dev dependency, run from `app/shell`); `--smoke` opens the app through LaunchServices and runs the smoke check inside it. Manual checklist: [docs/packaged-app.md](docs/packaged-app.md).
- Every experiment and algorithm folder has a `README.md` explainer (rule in CLAUDE.md; the scaffold writes a stub).
- Vite allows one dev server per project; Playwright reuses a running one.
- Reference images and thumbnails: see README.md, Tests.
- Claude Code's shared settings: `.claude/settings.json` (committed) sets the auto-compact window to 1M tokens (`autoCompactWindow`) for every session here, cloud ones included, since those read the repository's copy, not the user's `~/.claude/settings.json`. A per-model `modelSettings.<model>.autoCompactWindow`, which `/autocompact` writes, overrides it; personal overrides go in `.claude/settings.local.json`.

## Testing layers

| Layer | Where | What it proves |
|-------|-------|----------------|
| Core unit tests | `app/core` | Manifest parsing/validation (choices, presets, buffers, shared paths), library scan, gallery folders (resolving `folders.toml`, the four covers, edits that keep hand-written comments, moving an experiment between folders, refusing a broken file), parameter coercion, templates, saving, the watcher (one report per burst, shared files), pacing and encoding with the real ffmpeg (skipped without it) |
| Library test | `app/core/tests/library.rs` | Every experiment and algorithm in `experiments/` has no manifest issues, a README and a thumbnail; `folders.toml` has no issues and every folder has experiments and a full mosaic |
| GPU tests | `app/render/tests` | Shaders compile and render as expected; errors map to user lines (libraries and joined WGSL included); the plane view pans and zooms; buffers persist, keep their orientation in GLSL and WGSL, displace and colour a mesh from its vertex stage, see the pointer in their texels, step only while time moves, run in order and repeat, reset as told (`buffers.rs`); every library shader renders a non-blank image and matches its Metal reference where there is one (off a Mac, `OFF_METAL` exceptions aside); shader templates render; the grabber returns frames in order; pictures sample upright in GLSL and WGSL, beside buffers, with mip levels averaged in linear light (`textures.rs`) |
| Experiments' own tests | `experiments/*/tests/*.test.mjs`, run by `scripts/experiment-tests.sh` (both check scripts call it; Node strips TypeScript so tests import the sketches' `.ts` modules) | Grid Pathfinding: on 600 random grids Dijkstra, A* and Jump Point Search find equally cheap paths and every move is legal. Frost and Ice: aggregated frost is always attached to older frost, and drift pulls walkers towards the cold edge. The Cars experiments check models against closed forms (a linear bicycle's yaw rate, a traction-limited launch, a quarter car's transfer function, a circle's lap time), energy accounts (Crash, Soft-Body Car) and that their copied shared files match the originals; Game Car Physics also places every car at oblique headings (it must point that way and turn the way it is steered) and rolls the raycast cars over (their shell must stay on top of the ground) |
| Shell unit tests | `app/shell` | Thumbnails, `lab://` parsing (thumbnails, sketch files, README images), request numbering per slot |
| Interface unit tests | `app/ui/src/**/*.test.ts(x)` | Navigation, formatting, controls, search (folders while browsing, flat results while searching), the folder mosaic's layouts, minimal editor changes, sketch error locations, README link resolution |
| End-to-end | `app/ui/e2e` | Screens and flows in Chrome against the mock core; `lab.spec.ts`: editing and re-runs, outside edits, search, the New dialogs, captures, web sketches (in a real worker), comparisons; `readme.spec.ts`: the About tab, the experiment's README, where links lead, live README edits; `folders.spec.ts`: folder cards and their mosaic, a folder's page and breadcrumbs through it, search inside folders, New folder, Edit folder (rename, reorder, delete), a new experiment filed in a folder |
| Runner tests | `app/core/src/runner.rs` | Build output, time limits, crashes, stdin, killing the whole process tree |
| SDK tests | `sdk/rust/tests`, `sdk/python/tests` | Rendezvous with two surfaces; frame files across Rust, Python and C; Metal textures from C/C++ rendering into the shared surfaces; key messages; Python video clips |
| Smoke check | `SIMLAB_SMOKE=1` | The real app: display-rate output, pane alignment by geometry and pixels, input, hiding, recording a mesh shader; live editing on a scaffolded experiment (a README rewritten on disk shows in About with its image and re-runs nothing, edit on disk, broken edit kept, `save_source`), a recording decoded back to the shader's colour, a snapshot, keys reaching a shader, a Python video clip rendered and played, a TypeScript sketch with errors at its `.ts` lines; the web seed running in WKWebView and captured; a comparison of a shader and a native program (both layers aligned by geometry and pixels, linked drag, exit); then the Rust and Python seeds build, animate and follow forwarded drags and keys. `scripts/package.sh --smoke` runs it in the packaged app opened through LaunchServices |
| Library tour | `SIMLAB_SMOKE_TOUR`, `scripts/tour.sh` | Every algorithm in `experiments/` opened in the real app (through its folder's card, then its experiment's): it runs (no error state, live outputs at 10 fps or more), and its capture is a picture, not a flat frame; captures kept in `smoke-output/tour/` |

Off the Mac, `scripts/check-cloud.sh` runs every layer above except the shell's tests and the smoke check, which need macOS; `scripts/headless/` runs single experiments (see Developer workflows). Two experiments' tests run shaders on the processor and need `g++` and GLM (`libglm-dev`); without them that part says it is skipped.

## The library (`experiments/`)

Fifty-nine experiments, 241 algorithms. Patterns worth copying:

- **Shared scenes.** Shading Models and Light Transport keep the scene in a `.glsl` library in `shared/` (and Light Transport its image pass in `shared/display.frag`); each algorithm's file holds only what differs, so a linked comparison isolates the algorithm.
- **Stateful shaders.** Gray-Scott, Life-like CA, GPU Fluid (six buffers, one repeated 30 times, and a 1×1 buffer that remembers the pointer) and the three Light Transport renderers (accumulation in 32-bit floats, `reset_on` naming the parameters that matter).
- **Objects as distance fields.** Glass traces its shapes (a `shape` choice in the shared scene) from outside and from inside (`traceInside`, sphere tracing on the negated distance), so one tracer serves refraction through any shape.
- **A tiny buffer as interactive state.** Jelly's wobble is a damped spring in a 2×1 `rgba32float` buffer (`shared/wobble.frag`, listed by all four algorithms): texel 0 the state, texel 1 the input from the last step, so a click (down and up without moving) is told apart from an orbit drag. The progressive algorithm restarts its average while the spring moves.
- **A picture behind the effect.** Water on Glass samples `shared/street.png` through `[[shader.textures]]`; the picture is drawn by `shared/make_street.py` (seeded, so it is the lab's own) and blurred by reading its mip levels with a B-spline bicubic filter (`streetLevel` in `shared/window.glsl`), since a coarse level stretched bilinearly shows its texels.
- **Gather, don't scatter.** Simulated Drops moves drops between grid cells on the GPU by having every cell gather: each cell recomputes its neighbours' moves with the same hash of cell and step, so sender and receiver agree and mass is conserved.
- **A simulation on a sphere, with a life cycle.** Draining Film keeps the film on a 512×256 latitude-longitude buffer, and a 1×1 `life` buffer listed before it reads the film's top (as the last step left it) to decide when the bubble pops and when a new one starts; the film pass restarts itself when `life` says so.
- **Convex shapes from planes.** Gemstones' cuts are intersections of half-spaces (`shared/facets.glsl`), built once per pixel into a module-level array (`planes[]`) that the entry and exit functions read: no mesh, exact facets, any cut a list of planes. A shared file that reads parameters (`cut`, `pavilion`) is listed only by the algorithms that declare them; the others share `gem.glsl` and `dome.glsl`.
- **A simulation drawn as a mesh.** Flowing Lava steps a virtual-pipes flow in two buffers (`flux`, then `lava`) and draws the grid mesh lifted by the result: its vertex stage reads `lava` with `textureLod`, and a GLSL library (`terrain.glsl`, listed after the shared file it uses) gives every pass the same ground.
- **Filtering procedural detail.** Woven Satin measures a thread's size on screen with `fwidth` and blends from per-yarn shading to the cloth's average (warp and weft by their share of the weave) once threads are under about two pixels, instead of letting them alias into moiré.
- **More state than one texture holds.** Wind Tunnel's Lattice Boltzmann keeps nine populations in three buffers; since a pass sees the latest contents of buffers listed before it, three copy passes take the previous step's values first and the update passes read only the copies. **Pointer input in a fixed-size simulation** goes through a pane-scaled buffer (`walls`): only a buffer with the pane's shape can place the pointer in a letterboxed view.
- **Work once per step in a 1×1 pass.** Terrain's erosion algorithms march the pointer's ray against the land in a 1×1 buffer (`shared/aim.frag`, listed first) and every simulation pass reads the result, instead of each of 65,536 cells marching the same ray. The shared pass calls `surfaceAt(uv)`, which each algorithm defines in its own library for its own buffers.
- **One start, three methods.** Terrain's erosion algorithms all begin from `startingHeight` (`shared/land.glsl`); the Python one ports it to NumPy (`droplet-erosion/land.py`) so the comparison is like for like across runtimes.
- **A Rust crate shared by algorithms.** Sand and Snow's two Rust programs depend on `shared/view` (a path dependency, outside the Sim Lab workspace like the programs): the orbit camera, the shared surface, the floor, a sun shadow map and spheres drawn as ray-traced impostors. A program hands it a slice of grains, or (Snow) a GPU buffer its compute passes fill, so particles never return to the CPU. With `SIMLAB_FRAMES` set the view renders offscreen and writes frames instead, which is how `run_native.py --output frames` checks surface programs headless.
- **Scatter on the GPU with integer atomics.** Snow's MPM adds every particle's mass and momentum to grid nodes with `atomicAdd` on 32-bit integers (fixed point, 2¹⁶ per particle mass), since WGSL has no atomic float addition; a pass afterwards turns them back into floats.
- **Only the path differs.** Black Holes' three algorithms share everything but how a ray travels (`shared/space.glsl`: stars, the disk's light and its shifts), so linked cameras compare straight rays, one thin-lens kink and exact geodesics with nothing else changing. Star footprints come from `fwidth` of the final direction, looked up after the tracing loop so every pixel reaches it.
- **Lookup tables computed once.** Sky and Atmosphere's Hillaire sky keeps three tables in `rgba16float` buffers (linear filtering, unlike `rgba32float`): two are computed on step 0 and then copy themselves (`if (iStep > 0) { fragColor = texelFetch(own, …); return; }`), so they cost nothing per frame and are rebuilt only when `reset_on` names a parameter they depend on; the third is rebuilt every frame from the first two.
- **A pass that knows its round.** 2D Global Illumination's jump flood needs a different step size in each of its 13 passes, but `repeat` runs the same shader 13 times. Each texel keeps its round number in its fourth channel and advances it modulo 13, so every repetition knows which round it is and the field is rebuilt from scratch each step (`shared/field.frag`).
- **Cascades listed top down.** Radiance Cascades keeps one buffer per cascade, listed from the coarsest down, so each reads the one above as computed in the same step; with the scene, the pen and the distance field that is the runtime's limit of eight buffers.
- **Pictures shared by an experiment.** Image Effects' shaders read three PNGs from `shared/` as `[[shader.textures]]` (the lab's own renders, made with the thumbnails example's `--size` and `--out`), and the Python algorithm reads the same files with `simlab.load_png`. A 1×1 buffer keeps the before/after divider where the pointer last pressed.
- **Python tests beside a Python algorithm.** `experiments/*/*/test_*.py` run with pytest in the algorithm's own uv environment (`scripts/experiment-tests.sh`): Error Diffusion checks its vectorised wavefront order against the textbook loop.
- **WebGL sketches with the solver apart.** Cloth's algorithms are each a `solver.ts` (one step, no drawing) and a five-line `main.ts` handing it to the shared loop (`shared/sketch.ts`) and WebGL2 view (`shared/view.ts`); the property tests import the solvers directly in Node. The first WebGL2 sketches: an `OffscreenCanvas` WebGL2 context works in the app's WKWebView worker (the tour passes at 40–60 fps).
- **One start in three languages, bit for bit.** N-Body Gravity's galaxies are built by `collidingGalaxies` (`shared/nbody.ts`); the Python and Rust algorithms port its seeded generator (mulberry32, in 32-bit integer arithmetic) and draw the same numbers in the same order, and their tests compare stars against values printed by the TypeScript. Anything a port draws extra (the 3D disks' heights) comes from a second generator, so the shared sequence is not shifted.
- **Tiles in workgroup memory.** N-Body's GPU direct sum (`gpu-direct/src/nbody.wgsl`) has each workgroup copy 256 positions into `var<workgroup>` memory, wait at a barrier, and sum from there; threads past the last body still fill tiles (with massless bodies) so every thread reaches every barrier. The simulation's buffer is also the renderer's instance buffer.
- **One field, a tracer and three meshers.** Isosurfaces keeps its field twice, `shared/field.ts` and `shared/field.glsl` (same formulas, same time, and the meshers' view starts at the shader's `[shader] camera` pose, so a linked comparison lines up). Surface nets and dual contouring share `shared/dual.ts` (a vertex per crossed cell, a quad per crossed edge) and differ only in a `Place` function; the property test checks closedness, Euler characteristic and distance from the surface for every mesher.
- **A C program on the frames contract.** Chaos's Strange-Attractor Density (`attractor-density/main.c`) is the library's first C algorithm: it builds with `cc` against `sdk/c/simlab.c` into `build/` (ignored), writes frames with `simlab_frames_write`, and reads the stdin control lines itself (non-blocking `read`, a whitespace-tolerant `json_value` for the few fields it needs), since the C helper leaves stdin to the program.
- **Statistics accumulated per pixel in a plane view.** The Bifurcation Diagram's `orbits` buffer (`rgba32float`) adds, every step, each pixel's orbit hits and its column's Σ log|f'| from a fresh random start; `reset_on = ["camera", "map"]` starts over when the view or the map changes but not the exposure. Every texel carries its column's Lyapunov exponent, so the strip along the bottom reads it from its own texel.
- **Searches as generators.** Grid Pathfinding's algorithms yield the cells they touch; `shared/grid.ts` animates any of them.
- **A volume in a 2D buffer.** Fluid Simulation's 3D Smoke packs a 64³ volume into 512 × 512 buffers as an 8 × 8 atlas of slices (`smoke-3d/common.glsl`): `FETCH` reads a voxel with `texelFetch`, `SAMPLE` reads trilinearly from two hardware-filtered slices, each point kept half a texel inside its tile so filtering never crosses into the next slice (so the buffers it samples are `rgba16float`, linear; the pressure solve's are `rgba32float`, fetched only). Shadows are a buffer pass of their own, once per voxel per step, not a ray per sample.
- **Generators drawn as tiles.** Maze Generation's six algorithms are `function*`s yielding carve/wall/walk events over `shared/maze.ts`; the sketch replays a few a frame and draws a block maze (cell, passage and wall tiles, one pixel each, in a small `OffscreenCanvas` scaled up without smoothing), repainting only when something changed. Crisp at any size, with no canvas strokes.
- **Python image output.** The Buddhabrot refines a still with `lab.image()`.

The experiments added together in December 2026 (Destruction to Iridescent Materials, and the later algorithms of Cloth, N-Body Gravity, Water Rendering and Wind Tunnel) share some more:

- **A kit, copied and tested identical.** `kit.ts` (clamping, seeded chance, panels, charts, a 2D view called `Plane`) and `view3.ts` (WebGL2: meshes, instances, shadows, lines, an orbit camera, a 2D overlay) live in `experiments/destruction/shared/`; `scripts/sync-kit.sh <experiment> [kit.ts view3.ts]` copies them into another experiment's `shared/`, and `experiments/destruction/tests/copies.test.mjs` fails when any copy differs. Change the originals, then sync.
- **A model apart from its sketch, measured.** As in the Cars group. Numbers in the READMEs come from running the models in Node; the tests hold the ones that matter (closed forms, conservation, published values).
- **Custom passes in a shared 3D view.** `View3.end` leaves the depth buffer and `viewProjection`, so a sketch can draw with programs of its own before `overlay`: points, splats and a ray-marched volume in `experiments/gaussian-splatting/*/main.ts`.
- **Learning in the worker, in slices.** Gaussian Splatting trains on the processor for about 13 ms a frame (`budget` in `shared/studio.ts`); long jobs are generators (`sweeping` in `shared/stereo.ts`) or can stop in the middle of a step and go on (`Field.learn`). Gradients are written by hand and compared with small steps in the tests.
- **GLSL checked on the processor.** `scripts/headless/glsl_cpu.py` turns a shader's own source into C++ (GLM) and steps it; Paint and Ink's tests use it to show that pigment, ink and water are conserved, Iridescent Materials' to compare a shader's table with the same sums in TypeScript. They are skipped where `uv`, `g++` or GLM is missing.
- **A buffer that works out what is the same everywhere.** Paint and Ink's `brush.frag` works out in a buffer of a few texels what every brush does in this step, so that 400,000 places need not each find out (`watercolour/brush.frag`, `oil/brush.frag`).
- **A sheet of fixed size in a pane of any shape.** Paint and Ink simulates 800 × 500 places whatever the pane; `shared/hand.frag`, scaled with the pane, is what tells the pointer's place on it.
- **Cloth of any shape.** `experiments/cloth/shared/fabric.ts` (triangles, XPBD, capsules, splitting at corners, seams) serves the three algorithms about what cloth has to put up with; the older `cloth.ts` (a square grid) stays with the four that compare solvers.

The Cars group (twelve experiments, all TypeScript sketches) has its own:

- **Shared files copied, and tested identical.** An experiment can only list its own `shared/` files, so the tyre (`experiments/tyres/shared/tyre.ts`), the drivetrain pieces (`experiments/transmissions/shared/powertrain.ts`), the automatic gearbox (`experiments/differentials/shared/autobox.ts`) and the four-wheel car and world (`differentials/shared/fourwheel.ts`, `world.ts`) are copied into each experiment that uses them; each one's test fails if a copy differs from the original, so a fix goes into the original and is copied out.
- **A model apart from its sketch.** Each algorithm is a `model.ts` (its state and one step, no drawing) and a few lines of `main.ts` handing a `make(params)` to the experiment's `shared/sketch.ts`; the tests import the models in Node and drive them with the same scripted drivers as the sketches.
- **Opens already driving.** Every car sketch runs a scripted manoeuvre or driver (pure pursuit of a line, a speed target) until a driving key is pressed, so cards, thumbnails, the tour and a linked comparison all show the same thing with no input.
- **A fixed physics step fed by real time.** Steps of 1 ms (rigid cars), 0.5 ms (node-beam cars, BeamNG's rate) or 0.05 ms (Crash's stiff beams), as many a frame as real time asks, capped so a slow frame cannot snowball; slow motion divides the time.
- **An energy account as the test and the alarm.** Crash and the Soft-Body Car count every joule: kinetic, potential, elastic and contact energy, plus what damping, friction, plastic flow and broken beams took, less the work of engine, brakes, tyres and air (counted at each node's mean velocity over the step, which is exact for semi-implicit Euler's kinetic energy). Tests hold it constant; the soft-body car calls itself blown up when it has created energy, since an unstable step can melt a node-beam car rather than throw it apart.
- **Typed arrays for the hot loop.** `experiments/soft-body-car/shared/nodebeam.ts` builds nodes and beams in plain arrays, then `finish()` moves them into `Float64Array`s (positions, velocities and forces interleaved x y z) for the 2,000-a-second step; dissipative and outside forces go through `resist` and `push` so their work can be counted.
- **Geometry streamed to WebGL each frame.** The soft-body car's skin, node wheels and beam lines are rebuilt from the nodes every frame into growable `Float32Array`s and uploaded with `bufferData` (`view.stream`, drawn with `drawArrays`); fixed meshes stay indexed.
- **A run played ahead.** Crash steps a copy of the car through the whole crash at build, so the deceleration trace's scale and the moment of contact are known before the slow-motion replay starts.
- **A failed algorithm kept as a record.** `experiments/game-car/xpbd-attempt/` has a model and a README of what was tried, but no `algorithm.toml`, so the library does not list it.

## The P0 prototype (`prototype/`)

A separate Cargo workspace kept as a record of the experiment that proved the design (native layer under the web view; a separate process rendering into a shared IOSurface). The app's crates grew out of it; it is not built with the workspace.
