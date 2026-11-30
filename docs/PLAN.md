# Sim Lab: plan

**Status:** proposal. Nothing is built yet. The decisions in section 12 need an answer before scaffolding starts.

**Sketch:** https://claude.ai/artifact/MifZXLzMTm69eUoYcK67sY (three linked screens; private to the repo owner).

## 1. What it is

A local GUI lab for trying out algorithms, materials, graphics effects and simulations side by side. Every algorithm shows its source next to what it produces, and the source can be in whatever language suits it (GLSL, Python, C, C++, Rust, JavaScript, ...).

## 2. Screens

| # | Screen | Route | Contents |
|---|--------|-------|----------|
| 1 | Experiments gallery | `/` | Grid of experiments, each a thumbnail and a title. Search and tag filter. |
| 2 | Experiment | `/e/:experiment` | Grid of that experiment's algorithms, each a thumbnail and a title, with a language chip and a Live or Still badge. |
| 3 | Algorithm | `/e/:experiment/:algorithm` | The algorithm list shrinks to a rail on the left; a code pane and an output pane open beside it. |

Every screen is deep-linkable, so a specific algorithm can be bookmarked.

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
   ├─ sum-of-sines/
   │  ├─ algorithm.toml
   │  ├─ water.frag
   │  └─ thumbnail.webp
   ├─ gerstner-waves/
   │  ├─ algorithm.toml
   │  ├─ water.vert
   │  ├─ water.frag
   │  └─ thumbnail.webp
   ├─ fft-ocean/
   │  ├─ algorithm.toml
   │  ├─ main.py
   │  └─ pyproject.toml
   └─ sph-particles/
      ├─ algorithm.toml
      ├─ Cargo.toml
      └─ src/main.rs
```

`experiment.toml`

```toml
title = "Water Rendering"
description = "Ways to simulate and shade a water surface."
tags = ["graphics"]
cover = "gerstner-waves"   # whose thumbnail represents the experiment; default is the first algorithm
```

`algorithm.toml` for code that runs in the browser

```toml
title = "Gerstner Waves"
language = "glsl"
runtime = "shader"                  # shader | js | wasm | pyodide | native
files = ["water.vert", "water.frag"]  # tabs in the code pane
output = "canvas"                   # canvas | image | stream | video

[[params]]
name = "steepness"
type = "float"
min = 0.0
max = 1.0
default = 0.5
```

`algorithm.toml` for code that runs as a native process

```toml
title = "SPH Particles"
language = "rust"
runtime = "native"
build = "cargo build --release"
run = "./target/release/sph"
output = "stream"
```

## 4. Runtimes: how code in any language becomes output

The manifest's `runtime` field picks one of five runners. The UI treats them all the same way: start, stop, restart, feed parameters, receive output and logs.

| Runtime | Languages | Where it runs | Good for |
|---------|-----------|---------------|----------|
| `shader` | GLSL (WebGL2), WGSL (WebGPU) | Browser GPU | Real-time graphics effects and materials |
| `js` | JavaScript, TypeScript | Browser, sandboxed iframe | Canvas demos, quick algorithm visualisations |
| `wasm` | C, C++, Rust, Zig | Browser, compiled to WebAssembly by the lab server | CPU simulations at interactive rates with no streaming |
| `pyodide` | Python | Browser | NumPy-style experiments without a local Python |
| `native` | Anything with a command line | Local process started by the lab server | Heavy simulations, GPU compute, libraries that do not run in a browser |

`native` is what makes "any language" true. The other four exist because output produced inside the browser is smoother and needs no frame transport.

## 5. Output types

| Output | Shown as | Produced by |
|--------|----------|-------------|
| `canvas` | Live canvas | `shader`, `js`, `wasm`, `pyodide` |
| `image` | Still image | Any runtime |
| `stream` | Live frames drawn to a canvas | `native` |
| `video` | Pre-rendered clip that loops | `native`, for simulations too slow to run live |

Logs from any runtime go to the console under the output.

## 6. Contract for native programs

A native program does not need to know about the lab beyond a few environment variables.

- **Still output:** write an image file into `$SIMLAB_OUT`. The newest file is displayed.
- **Live output:** write frames to the pipe at `$SIMLAB_FRAMES`. Each frame is a small fixed header (width, height, pixel format) followed by raw RGBA bytes. The server forwards frames over a WebSocket and the browser draws them.
- **Logs:** stdout and stderr appear in the console.
- **Parameters:** initial values arrive in `$SIMLAB_PARAMS` as JSON. Live changes arrive as JSON lines on stdin.

Small optional helpers hide the framing: `simlab.frame(array)` for Python, `simlab_frame(pixels, w, h)` for C and C++, `simlab::frame(&buf, w, h)` for Rust.

## 7. Architecture

```
experiments/  (folders + manifests)
      │  scan + watch
      ▼
┌───────────────── Lab server (local, 127.0.0.1) ─────────────────┐
│ Registry ── REST ──► experiments, algorithms, sources, thumbnails│
│ Runner   ── WS ────► build + run native code, logs, frames       │
└────────────────────────────────┬─────────────────────────────────┘
                                 │ HTTP + WebSocket
                                 ▼
┌───────────────────────── Web UI (browser) ───────────────────────┐
│ Gallery → Experiment → Algorithm view                            │
│ Code pane            Output pane (one renderer per output type)  │
│ Browser runtimes in a sandboxed iframe: shader, js, wasm, pyodide│
└──────────────────────────────────────────────────────────────────┘
```

Why these boundaries:

- **Registry in the server, not the UI.** One place validates manifests and reports broken ones, and the UI stays a plain client.
- **Browser runtimes inside a sandboxed iframe.** Experiment code that loops forever or throws cannot take the app shell down; tearing down the iframe is a clean stop.
- **Native runs as child processes.** The server owns build caching, timeouts and killing the process tree.
- **The server listens on localhost only.** It executes whatever is in `experiments/`, so it must never be exposed to a network.

Proposed repository layout:

```
sim-lab/
├─ apps/
│  ├─ web/        # UI
│  └─ server/     # registry, runner, frame streaming
├─ packages/
│  ├─ shared/     # manifest schema, protocol types (used by both apps)
│  └─ sdk/        # optional helpers for Python, C/C++, Rust
├─ experiments/   # the library
└─ docs/
```

## 8. Recommended stack

Library versions get checked against current documentation when scaffolding starts.

| Layer | Choice | Reason |
|-------|--------|--------|
| Language | TypeScript for both UI and server | One toolchain; the manifest schema is shared instead of duplicated |
| UI | React + Vite | Fast dev loop, large ecosystem |
| Styling | Tailwind CSS | Consistent tokens, little custom CSS |
| Code pane | CodeMirror 6 | Lighter than Monaco, covers every language listed, editable later |
| Panes | A resizable split-pane component | Drag to resize code against output |
| Server | Node with a small HTTP framework + WebSocket | Good at child processes and binary streams |
| Manifest validation | Zod schema in `packages/shared` | Clear errors for malformed manifests |
| Logging | Structured logger with levels on the server; per-run logs streamed to the UI console | |
| Tests | Vitest for units, Playwright for the browser flow | |
| Packages | pnpm workspaces | |
| Python experiments | uv | Per-algorithm environments from `pyproject.toml` |

## 9. Milestones

**M0. Foundation.** Repository scaffold, tooling, manifest schema, registry scanner with tests, README and ARCHITECTURE.

**M1. Browse and view, browser runtimes.** The three screens. Read-only code pane with file tabs. `shader` and `js` runners. Thumbnails from a file or the capture button. Seed experiment: Water Rendering with Sum of Sines and Gerstner Waves. The lab is usable at the end of this milestone.

**M2. Native runner.** Build, run and stop. Still-image and live-stream outputs. Console. Python (via uv), C, C++ and Rust, with the helper SDKs. Seed algorithms: FFT Ocean in Python, SPH Particles in Rust.

**M3. Lab ergonomics.** Parameters panel generated from the manifest. Edit code and re-run. Frame-rate and timing readout. Snapshot and recording. Search and tags. A scaffold command for new experiments and algorithms.

**M4. Reach.** `wasm` and `pyodide` runners. Side-by-side comparison of two algorithms. Static export of browser-only experiments for sharing.

## 10. Testing

- **Unit:** manifest validation (including malformed manifests), registry scanning, frame header encode and decode.
- **Runner integration:** tiny fixture algorithms per language that emit one still image or a few frames; checks for build failure, crash, timeout and stop.
- **Browser flow:** gallery to experiment to algorithm; the canvas is not blank; a still image appears; a build error shows in the console.

## 11. Risks

| Risk | Handling |
|------|----------|
| Streaming native frames is bandwidth-heavy at high resolution | Start with raw RGBA at modest resolution on localhost; move to a compressed codec only if measurements call for it |
| Native toolchains may be missing on the machine | The server detects compilers and interpreters and marks affected algorithms as "toolchain missing" instead of failing on run |
| Native programs that open their own window cannot be embedded | Render off-screen and stream frames, or use a browser runtime for that algorithm |
| Experiment code is arbitrary code | Localhost only, sandboxed iframe for browser code, timeouts and process-tree kill for native code |

## 12. Open decisions

1. **App form.** Recommended: a local web app (one command starts the server and opens the browser). Alternatives: a desktop wrapper later, or a hosted static site that gives up the `native` runtime.
2. **Server language.** Recommended: TypeScript. Alternative: Python with FastAPI, if most of the lab's own tooling should be Python.
3. **Editing.** Recommended: read-only code pane in M1, editing in M3. Alternative: editable from M1, which moves hot-reload work earlier.
4. **Extras in the sketch.** Keep or drop the algorithm rail, parameters panel, console, and tags.
