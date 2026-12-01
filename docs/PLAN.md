# Sim Lab: plan

**Status:** everything in this plan is built: P0 and M0 to M4 (section 9), plus the pieces that were still open after M4 (video output, keyboard input, TypeScript sketches, Metal textures for C and C++, the packaged app and its checklist; 2026-12-01). The section 12 decisions were taken by default, following the recommendations; the owner can still change them.

**Commentable copy of this plan:** https://claude.ai/artifact/2vKTA7F4eANMAzoaYrrZ1q (private to the repo owner). Feedback arrives there; keep this file in step with it.

**Sketch:** https://claude.ai/artifact/MifZXLzMTm69eUoYcK67sY (three linked screens; private to the repo owner). Its small "runs in the browser" labels predate the move to a desktop app.

## 1. What it is

A Mac desktop app for trying out algorithms, materials, graphics effects and simulations side by side. Every algorithm shows its source next to what it produces, all rendering is done natively on the GPU, and the source can be in whatever language suits it (GLSL, WGSL, Rust, C, C++, Python, JavaScript, ...).

Decided on 2026-12-01: a desktop app with a native output pane, instead of an app in the browser. Reason: game-style renderers written in Rust, C or C++ must run at full speed inside the output pane, and streaming their frames into a browser costs resolution, frame rate and input latency.

## 2. Screens

| # | Screen | Contents |
|---|--------|----------|
| 1 | Experiments gallery | Grid of experiments, each a thumbnail and a title. Search and tag filter. |
| 2 | Experiment | Grid of that experiment's algorithms, each a thumbnail and a title, with a language chip and a Live or Still badge. |
| 3 | Algorithm | The algorithm list shrinks to a rail on the left; a code pane and an output pane open beside it. |

Things in the sketch that go beyond the original brief, and can be dropped:

- **Algorithm rail** on screen 3, so switching between algorithms does not need a trip back to screen 2.
- **Parameters panel** under the output (sliders generated from the manifest).
- **Console** under the output (build errors, program logs).
- **Tags and search** on the gallery.
- **"Use current frame as thumbnail"** button, so thumbnails come from real output.

## 3. The library is a folder

No database. An experiment is a folder, an algorithm is a subfolder, and a small manifest describes each. Adding an algorithm means adding a folder.

```
experiments/
└─ water-rendering/
   ├─ experiment.toml
   ├─ gerstner-waves/
   │  ├─ algorithm.toml
   │  ├─ water.vert
   │  ├─ water.frag
   │  └─ thumbnail.webp
   ├─ game-style-water/
   │  ├─ algorithm.toml
   │  ├─ Cargo.toml
   │  └─ src/main.rs
   └─ fft-ocean/
      ├─ algorithm.toml
      ├─ main.py
      └─ pyproject.toml
```

`experiment.toml`

```toml
title = "Water Rendering"
description = "Ways to simulate and shade a water surface."
tags = ["graphics"]
cover = "gerstner-waves"   # whose thumbnail represents the experiment; default is the first algorithm
```

`algorithm.toml` for a shader that the app compiles and runs itself

```toml
title = "Gerstner Waves"
language = "glsl"
runtime = "shader"                    # shader | native | web
files = ["water.vert", "water.frag"]  # tabs in the code pane
output = "surface"                    # surface | frames | image | video | canvas

[[params]]
name = "steepness"
type = "float"
min = 0.0
max = 1.0
default = 0.5
```

`algorithm.toml` for a native program that renders on the GPU

```toml
title = "Game-Style Water"
language = "rust"
runtime = "native"
build = "cargo build --release"
run = "./target/release/water"
output = "surface"   # draws on the GPU into the surface shared with the app
```

A CPU program, such as one in Python, sets `output = "frames"` instead.

## 4. Runtimes: how code in any language becomes output

The manifest's `runtime` field picks one of three runners. The app treats them all the same way: start, stop, restart, feed parameters, receive output and logs.

| Runtime | Languages | Where it runs | Good for |
|---------|-----------|---------------|----------|
| `shader` | WGSL, GLSL | Inside the app, compiled for Metal | Real-time graphics effects and materials |
| `native` | Anything with a command line: Rust, C, C++, Python and others | Its own process, started by the app | Game-style renderers, heavy simulations, GPU compute |
| `web` | JavaScript, TypeScript | The interface's web view | Quick 2D sketches and algorithm visualisations |

`native` is what makes "any language" true. GPU programs keep their full speed because they draw straight into a surface the app shares with them.

## 5. Output types

| Output | Shown as | Produced by | How it reaches the pane |
|--------|----------|-------------|-------------------------|
| `surface` | Live GPU rendering at full speed | `shader`, and `native` programs that render on the GPU | Drawn into a GPU surface shared with the app, with no copying |
| `frames` | Live frames from CPU code | `native` programs such as Python simulations | Written to shared memory and uploaded to the GPU once per frame |
| `image` | Still image | `native` | An image file |
| `video` | Pre-rendered clip that loops | `native`, for simulations too slow to run live | A video file |
| `canvas` | Live canvas | `web` | Drawn by the web view |

Logs from any runtime go to the console under the output.

## 6. Contract for native programs

A native program talks to the lab through a few environment variables, its standard streams and one small helper library.

- **Full-speed GPU output:** get the shared surface from the helper, render into it, and mark each frame as finished.
- **Live CPU output:** hand each frame to the helper, which writes it to shared memory.
- **Still output:** write an image file into `$SIMLAB_OUT`. The newest file is displayed.
- **Logs:** stdout and stderr appear in the console.
- **Parameters:** initial values arrive in `$SIMLAB_PARAMS` as JSON. Live changes arrive as JSON lines on stdin.
- **Camera and input:** pointer and key events from the output pane arrive on stdin, alongside parameter changes.

Helpers come first for Rust (the surface as a wgpu or Metal texture), for C and C++ (a Metal texture), and for Python (frames from a NumPy array).

## 7. Architecture

```
┌──────────────────────┐          ┌──────────────────────────────────────┐
│ experiments/         │          │ Native programs (separate processes) │
│ folders + manifests  │          │ GPU: Rust, C, C++   CPU: Python, ... │
└──────────┬───────────┘          └───────▲──────────────────┬───────────┘
           │ scanned + watched            │ control, logs    │ surface or frames
┌──────────▼──────────────────────────────▼──────────────────▼───────────┐
│ Sim Lab desktop app                                                    │
│  Rust core:  Registry        Runner            Native output surface   │
│              (manifests)     (build, run,      (shaders on Metal,      │
│                              stop, input)       shared surfaces,frames)│
│                 │ lists, sources   ▲ run, stop, tune      │ fills pane │
│  ┌──────────────▼──────────────────┴──────────────────────▼──────────┐ │
│  │ Interface, built with web technology: gallery, experiment page,   │ │
│  │ code pane, parameters, console. The output pane is a transparent  │ │
│  │ cut-out, so the native surface underneath shows through.          │ │
│  └───────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

Why these boundaries:

- **Interface in web technology, output native.** The gallery, code pane and controls are ordinary interface work, where web tools are fastest. Only the output needs the GPU directly.
- **One native GPU path.** Shaders, shared surfaces and CPU frames all end up as textures on the same surface, so every algorithm is shown the same way.
- **Native programs as separate processes.** A crash or hang stays in that program, and any language can take part.
- **No network server.** The interface talks to the core inside the app, so nothing listens on a port.

Repository layout (as built; the handoff's proposal to keep the core free of Tauri was adopted):

```
sim-lab/
├─ app/
│  ├─ core/       # Rust library: manifests, library, runner, templates, watcher,
│  │              # video encode/decode, TypeScript stripping (no Tauri, no GPU)
│  ├─ render/     # Rust library: shader runtime, blits, captures (GPU, no window)
│  ├─ shell/      # Tauri desktop app: native layers, compositor, commands, slots
│  └─ ui/         # TypeScript interface shown in the web view; web sketch runtime
├─ sdk/           # helpers: rust/ (simlab), python/, c/ (+ Metal textures), web/ (sketch types)
├─ experiments/   # the library (each experiment and algorithm has a README)
├─ prototype/     # P0 throwaway test of the native output pane
├─ scripts/       # dev, run, check, package
└─ docs/
```

## 8. Recommended stack

Library versions get checked against current documentation when scaffolding starts.

| Layer | Choice | Reason |
|-------|--------|--------|
| Desktop shell | Tauri | A small Rust core plus the system web view, in a window that can also hold a native GPU layer |
| Core language | Rust | Owns the GPU surface, child processes and shared memory without a second runtime |
| GPU layer | wgpu on Metal | Compiles WGSL and GLSL natively; the same code can target other platforms later |
| Interface | TypeScript, React with Vite | Fast development loop, large ecosystem |
| Styling | Tailwind CSS | Consistent tokens, little custom CSS |
| Code pane | CodeMirror 6 | Lighter than Monaco, covers every language listed, editable later |
| Manifest validation | Parsed and validated in the Rust core, with TypeScript types generated from the same definitions | One definition, clear errors for malformed manifests |
| Logging | Structured logger with levels in the core; per-run logs streamed to the console | Build and run problems show up inside the app |
| Tests | Rust tests for the core; Vitest and Playwright for the interface, run in a browser against a mocked core | The core and the interface can each be tested on their own |
| Packages | Cargo workspace for the core and helpers, pnpm for the interface | One repository for everything |
| Python experiments | uv | Per-algorithm environments from `pyproject.toml` |

## 9. Milestones

**P0. Prototype.** Done (2026-12-01): all four pass criteria verified. A throwaway test: a window whose web-built pane shows a native GPU surface, one shader drawn on it, and one separate program sharing a surface with it. It answers whether the design holds before anything is built on it.

**M0. Foundation.** Done (2026-12-01). Repository scaffold, desktop shell, tooling, manifest schema, folder scanner with tests, README and ARCHITECTURE.

**M1. Browse and view.** Done (2026-12-01); parameters panel and thumbnail capture pulled forward from M3. The three screens. Read-only code pane with file tabs. The `shader` runtime on the native surface. Thumbnails from a file or the capture button. Seed experiment: Water Rendering with Sum of Sines and Gerstner Waves. The lab is usable at the end of this milestone.

**M2. Native programs.** Done (2026-12-01); helpers for Rust, Python and C/C++, double-buffered shared surfaces. Video output and the C/C++ Metal texture helper followed after M4. Build, run and stop. The shared GPU surface for Rust, C and C++ renderers. Shared-memory frames and still images for Python and other programs. Console. Camera input. Seed algorithms: a game-style water renderer in Rust, FFT Ocean in Python.

**M3. Lab ergonomics.** Done (2026-12-01); edits re-run on save from any editor (a folder watcher), and a shader edit that fails keeps the last good version running. Parameters panel generated from the manifest. Edit code and re-run. Frame-time readout. Snapshot and recording. Search and tags. A scaffold command for new experiments and algorithms.

**M4. Reach.** Done (2026-12-01); sketches run in a worker on an OffscreenCanvas, and a comparison runs each algorithm in its own output slot (native layer, surface, program), so a shader can sit beside a native program. Recording is for GPU output only. The `web` runtime for quick JavaScript sketches. Side-by-side comparison of two algorithms.

## 10. Testing

- **Core:** manifest validation (including malformed manifests), folder scanning, the shared-memory frame format, and runner behaviour on build failure, crash, timeout and stop.
- **Rendering:** each seed shader rendered off-screen and compared with a reference image.
- **Interface:** gallery to experiment to algorithm in a browser against a mocked core; a build error reaches the console.
- **The real app:** a smoke check (`scripts/check.sh --smoke`) drives the desktop app and checks by geometry and by pixels; `scripts/package.sh --smoke` runs it in the packaged app opened the way Finder opens it. What it cannot see is in the manual checklist, [docs/packaged-app.md](packaged-app.md).

## 11. Risks

| Risk | Handling |
|------|----------|
| Placing a native GPU surface under a web-built interface, and sharing a surface between processes, is unproven here | The P0 prototype tests exactly this first. Fallbacks if it fails: a fully native interface, or native renderers that open their own window |
| The design is Mac-first, because surface sharing uses a macOS mechanism | The rest of the stack is cross-platform. A second platform needs its own sharing layer, planned only if wanted |
| Native toolchains may be missing on the machine | The app detects compilers and interpreters and marks affected algorithms as "toolchain missing" instead of failing on run |
| Experiment code is arbitrary code | Native programs run as separate processes with timeouts and a process-tree kill; nothing listens on a network port |
| Browser test tools may not be able to drive the packaged Mac app | Interface tested in a browser against a mocked core, core tested natively, the app driven by its own smoke check (also inside the packaged app), and a short manual checklist: [docs/packaged-app.md](packaged-app.md) |

## 12. Decisions

Taken by default on 2026-12-01, following the recommendations, when the owner asked to keep building; any can be revisited.

1. **Editing.** Read-only code pane in M1, editing in M3.
2. **Extras in the sketch.** All kept: algorithm rail, parameters panel, console, tags, thumbnail button. The sketch's "New experiment" and "New algorithm" buttons wait for M3's scaffold command.
3. **Platforms.** Mac only until the lab is useful.
