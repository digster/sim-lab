# P0 prototype: native output pane

A throwaway test of the riskiest idea in [`docs/PLAN.md`](../docs/PLAN.md): a desktop window whose web-built interface leaves the output pane transparent, with a native GPU layer underneath, and a separate process drawing into a surface shared with the app.

Nothing here is meant to survive into the real app as is. The findings are what matter (see "Findings" below and `memory/` for the latest run).

## What it shows

- **`app/`** (`p0-app`): a Tauri 2 window. The page in `app/ui/` is plain HTML, CSS and JS. Its `#pane` element paints nothing. A layer-hosting `NSView` with a `CAMetalLayer` sits directly below the WKWebView, and a compositor thread (wgpu on Metal) draws into it at display rate. The source toggle switches the pane between:
  - **In-app shader**: `app/src/compositor.wgsl`, animated water with a ripple at the pointer.
  - **Separate process**: `p0-renderer`, which draws into a shared IOSurface that the compositor samples.
- **`renderer/`** (`p0-renderer`): the separate program. It has its own process and its own wgpu device, and follows the native-program contract (`SIMLAB_SURFACE_SERVICE`, JSON lines on stdin, acks on stdout, logs on stderr).
- **`shared/`** (`p0-shared`): the IOSurface wrapper, the Mach-port rendezvous that hands the surface to the child, and the control protocol.

## Run it

```bash
cargo build --workspace
```

```bash
cargo run -p p0-app
```

The app starts `p0-renderer` from the same target folder (override with `P0_RENDERER=/path/to/binary`). Logs use `RUST_LOG` (default `info`).

## Self-check of the four pass criteria

```bash
P0_SELFTEST=1 P0_SELFTEST_EXIT=1 cargo run -p p0-app
```

This drives the real window for about 20 seconds: it clicks the source toggle through the page, resizes the window, and sends mouse events through `NSWindow.sendEvent`. It writes `selftest-output/report.json` (git-ignored). Exit codes: `0` all passed, `1` something failed, `2` could not run.

- The window must be **visible**. A locked screen, a sleeping display or another Space blocks the checks, because Core Animation stops handing out drawables and WebKit drops input.
- Screenshot checks need **Screen Recording** permission for the app that launches `p0-app` (System Settings → Privacy & Security → Screen Recording). Without it they are reported as `skipped`, not failed.

Unit tests (IOSurface round trip, GPU writes landing in shared memory, Mach rendezvous, protocol):

```bash
cargo test --workspace
```

## How the pieces fit

```
 web page (WKWebView, transparent #pane)        p0-renderer (own process)
   │ pane_rect / pointer / set_source (IPC)       ▲ stdin: surface, pointer, quit
   ▼                                              │ stdout: acks   stderr: logs
 p0-app main thread ── NSView+CAMetalLayer ◄── compositor thread (wgpu)
   │                     (below the web view)        ▲ samples
   └─ program host ── IOSurface (Mach port via bootstrap rendezvous) ─┘
                          ▲ renders into (wgpu, hal import)
                          └──────────────── p0-renderer
```

## Findings so far

- **The page viewport is inset under the title bar.** Tauri's default title bar style makes the content view full-size, and on macOS 26+ WebKit starts the page below the title bar (`obscuredContentInsets`, 32 pt here). Page coordinates therefore need that inset added before they become web-view coordinates. Without it the native layer sits 32 pt too high (see `native_layer.rs`, `viewport_origin`).
- **IOSurface sharing works without deprecated global IDs.** `bootstrap_check_in` with a per-PID name, then `bootstrap_look_up` from the child and a complex Mach message carrying `IOSurfaceCreateMachPort`'s right.
- **wgpu 30 imports IOSurface-backed Metal textures cleanly** (`texture_from_raw` + `create_texture_from_hal`). Imported textures count as initialised, so wgpu never clears the other process's pixels.
- **A hidden window blocks the render loop.** wgpu sets `allowsNextDrawableTimeout = false`, so `get_current_texture` waits forever while the window is occluded. The real compositor should pause on `NSWindow.occlusionState`.
- Not solved in P0: frame synchronisation between the renderer and the compositor (the renderer waits for its GPU work, the app samples whatever is there, so tearing is possible), and colour management beyond tagging the layer sRGB.
