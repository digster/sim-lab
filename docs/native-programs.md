# Native programs

An algorithm with `runtime = "native"` is any program with a command line, run as its own process. The app builds it, runs it, shows its output in the pane and its logs in the console, and stops it when you leave. Helpers implement this contract for Rust (`sdk/rust`, crate `simlab-sdk`, imported as `simlab`), Python (`sdk/python`, package `simlab`) and C/C++ (`sdk/c/simlab.h`); anything else can speak it directly.

## Manifest

```toml
title = "Game-Style Water"
language = "rust"
runtime = "native"
build = "cargo build --release"        # optional; run in the algorithm folder
run = "./target/release/water"         # required; run in the algorithm folder
output = "surface"                     # surface | frames | image
files = ["src/main.rs", "src/water.wgsl", "Cargo.toml"]
```

Commands run through `sh -c` in the algorithm's folder, with your login shell's `PATH`. Missing tools (the first word of `build` or `run`) are shown on the algorithm's card. The build runs every time the algorithm opens (incremental builds are quick) and has a 10-minute limit.

## Environment

| Variable | Set for | Meaning |
|----------|---------|---------|
| `SIMLAB_PARAMS` | all | Initial parameter values, a JSON object by name |
| `SIMLAB_WIDTH`, `SIMLAB_HEIGHT` | all | The output pane's size in pixels at start |
| `SIMLAB_SURFACE_SERVICE` | `output = "surface"` | Where to fetch the shared GPU surfaces |
| `SIMLAB_FRAMES` | `output = "frames"` | Where to create the frame file |
| `SIMLAB_OUT` | `output = "image"` | A folder to write images into |

## Standard streams

- **stdout** and **stderr** appear in the console. A stdout line that is a protocol message (below) is consumed instead.
- **stdin** carries JSON lines from the app. Unknown message types should be ignored. Stdin closing means the app is gone: exit.

### From the app (stdin)

```json
{"type":"surface","generation":2,"width":1664,"height":1096}
{"type":"params","values":{"steepness":0.7,"foam":true}}
{"type":"pointer","kind":"down","x":420.0,"y":300.5,"buttons":1}
{"type":"pointer","kind":"wheel","x":420.0,"y":300.5,"buttons":0,"delta":-120.0}
{"type":"key","kind":"down","key":"a","code":"KeyA"}
{"type":"key","kind":"up","key":"ArrowLeft","code":"ArrowLeft","shift":true}
{"type":"pause","paused":true}
{"type":"quit"}
```

Pointer coordinates are pixels of your output (surface or frame) with a top-left origin; `kind` is `down`, `move`, `up`, `leave` or `wheel`.

Keys arrive while the output pane has focus (a click gives it focus). `kind` is `down` or `up`; `key` is the character or key name (`"a"`, `"A"`, `"ArrowLeft"`), `code` the physical key whatever the keyboard layout (`"KeyA"`, `"ArrowLeft"`, `"Space"`), which is the one to use for controls. `repeat`, `shift`, `ctrl`, `alt` and `meta` appear when true. Keys still held when the pane loses focus get an `up`. ⌘ shortcuts, Tab and Escape stay with the app. The helpers track held keys: `program.key_down("KeyW")` (Rust), `lab.key_down("KeyW")` and `KeyEvent` from `lab.poll()` (Python).

### To the app (stdout)

```json
{"type":"frame","generation":2,"buffer":0}
```

## Outputs

### `surface`: GPU programs

The app shares **two** IOSurfaces of the pane's size (a generation). Fetch them through the Mach bootstrap service named in `SIMLAB_SURFACE_SERVICE`, render a frame into one buffer, wait for the GPU to finish, then print `{"type":"frame","generation":G,"buffer":B}` and render the next frame into the other buffer. The app only ever shows finished buffers, so there is no tearing. When the pane changes size the app sends a `surface` message with a new generation: fetch the new pair.

In Rust, `simlab::Program::connect()` and `shared_target()` do all of this; see the doc example in `sdk/rust/src/program.rs` and the Game-Style Water seed. In C or C++, `simlab_request_surfaces()` returns the two `IOSurfaceRef`s to wrap as Metal textures, and `simlab_frame_ready()` announces a frame. Surfaces are BGRA8; write display-ready (sRGB-encoded) colours.

### `frames`: CPU programs

Create the file at `SIMLAB_FRAMES` with a 32-byte header and two RGBA8 buffers (layout in `sdk/rust/src/frames.rs`), write a frame into one buffer, then print `{"type":"frame","buffer":B}`. Choose any frame size; the app letterboxes it into the pane. Python: `simlab.connect().frames(width, height)` gives an object whose `write(array)` takes a `(height, width, 4)` or `(height, width, 3)` `uint8` NumPy array.

### `image`: stills

Write PNG files into `SIMLAB_OUT`; the newest one is shown. The program may exit when done.

## Lifecycle

Opening the algorithm runs `build` (output in the console), then `run`. Restart stops and re-runs. Leaving the screen, opening another algorithm or quitting the app closes stdin, then sends SIGTERM to the program's process group, then SIGKILL after a second. A program that exits on its own shows its exit status in the console.

Saving one of the files the manifest lists (in the code pane or any editor) stops the program, rebuilds and restarts it with the current parameter values. Changes to other files in the folder (lock files, build output in `target/`, `.venv/`, `build/`) never restart it.

The **New algorithm** dialog (or `simlab-new`) has two native templates that run as created: a Rust GPU program (`rust-native`, drawing into the shared surface with the SDK) and a Python frames program (`python-frames`, NumPy frames through uv).
