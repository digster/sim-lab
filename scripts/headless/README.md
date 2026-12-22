# Headless checks for experiments

Tools for checking an experiment without opening the app: in a Linux
container (a cloud session, where the app cannot run) or on the Mac. They
are how every algorithm in `experiments/` was run and pictured when it was
written. Outputs are PNGs to look at; nothing here is part of `check.sh`.

| Tool | Runs | How |
|------|------|-----|
| `variant.py` | A **shader** algorithm, with some parameter defaults changed | Copies the experiment to a temporary library and renders it with `cargo run -p simlab-render --example thumbnails` (stateful shaders run from the start for `--time` seconds) |
| `glsl_cpu.py` | A **shader** algorithm in GLSL with buffers (full screen, no camera), on the processor | Turns its passes into C++ with GLM and steps them: 4 to 6 times faster than the software GPU, and `--dump` reads a buffer out for checks. Needs `g++` and `apt-get install libglm-dev`. |
| `run_native.py` | A **native** program (`frames` or `image` output; `surface` programs that can also write frames with `--output frames`, as Sand and Snow's do) | Builds and runs it as the app does (`SIMLAB_PARAMS`, `SIMLAB_FRAMES` / `SIMLAB_OUT`, JSON on stdin), optionally drags the pointer, reads the last frame or image, quits |
| `sketch.mjs` + `serve_lab.mjs` | A **web** sketch (JavaScript or TypeScript) | Loads the app's own sketch worker from the Vite dev server in Chromium and gives it the sketch's files from `serve_lab.mjs`, which serves them like the app's `lab://` route (listed files only, shared files, TypeScript stripped); captures the canvas |
| `pngio.py` | | PNG decoding and encoding with NumPy and zlib, and `fit` (a 640×400 thumbnail, letterboxed like the app's) |

```bash
# Shaders (in a container: a software GPU from the pre-installed Chromium)
export VK_ICD_FILENAMES=$(ls /opt/pw-browsers/chromium-*/chrome-linux64/vk_swiftshader_icd.json | head -1)
python3 scripts/headless/variant.py fractals/mandelbrot /tmp/m.png colouring=Distance --time 3
```

```bash
# The same GLSL on the processor: 1,500 steps of ink, with a picture after 300 too
uv run --project sdk/python python scripts/headless/glsl_cpu.py paint-and-ink/ink /tmp/ink.png --steps 1500 --shots 300
```

```bash
# Native programs (numpy comes from the Python SDK's environment)
uv run --project sdk/python python scripts/headless/run_native.py experiments/fluid-simulation/lattice-boltzmann --seconds 30 --out /tmp/lbm.png --thumb
```

```bash
# Web sketches: the interface's dev server, the file server, then the sketch
pnpm --dir app/ui exec vite --port 5173 --strictPort &
node scripts/headless/serve_lab.mjs experiments 5180 &
SIMLAB_E2E_CHROMIUM=/opt/pw-browsers/chromium node scripts/headless/sketch.mjs grid-pathfinding/a-star /tmp/astar.png 6
```

`sketch.mjs` takes `<experiment>/<algorithm> <out.png> [seconds] [WxH] [params JSON] [drag x0,y0,x1,y1]`;
without `SIMLAB_E2E_CHROMIUM` it uses the installed Chrome, as the
end-to-end tests do. `--ratio 1` with half the size (`640x400 --ratio 1`)
shows the same layout as `1280x800` at the default ratio of 2 with a quarter
of the pixels, which a WebGL sketch on a software GPU needs. Two options
drive and picture a sketch over time:

- `--keys KeyW@0.5-3,Space@4` holds each physical key (the `code` the app
  sends: `KeyW`, `ArrowLeft`, `Space`, `Digit2`) from 0.5 to 3 seconds after
  the start, or taps it at 4 s. The worker gets them as it gets the app's,
  so `lab.keys` and the sketch's `key` callback both see them.
- `--shots 1,2.5` also captures the canvas at those times, as
  `<out>-1s.png` and `<out>-2.5s.png` beside `<out.png>`.

```bash
# Fluid Simulation's SPH with the left arrow held: the water sloshes left
SIMLAB_E2E_CHROMIUM=/opt/pw-browsers/chromium node scripts/headless/sketch.mjs fluid-simulation/sph /tmp/sph.png 3 800x500 '{}' --keys ArrowLeft@0.5-3 --shots 0.4
``` `serve_lab.mjs` needs Node 22.13 or newer (it strips
TypeScript with `node:module`'s `stripTypeScriptTypes`, which, unlike the
app's oxc, rejects enums and parameter properties: sketches here avoid
them).
