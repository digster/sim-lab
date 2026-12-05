# Web sketches

An algorithm with `runtime = "web"` is a JavaScript module the app runs in the interface's web view, drawing on a canvas that fills the output pane. It suits quick 2D sketches and visualisations of an algorithm's state; for full-speed GPU work use the `shader` runtime or a native program.

```toml
title = "Height-Field Ripples"
language = "javascript"
runtime = "web"
output = "canvas"
files = ["main.js", "waves.js"]   # the first .js, .mjs, .ts or .mts file is the entry module
```

**New algorithm → JavaScript canvas sketch** or **TypeScript canvas sketch** (or `simlab-new algorithm <experiment> <title> --template js-canvas` / `ts-canvas`) makes one that runs as created.

## The module

The entry module exports any of these; the app calls them:

| Export | When |
|--------|------|
| `setup(lab)` | Once, before the first frame. May be `async` (load data first). |
| `draw(lab)` | Every display frame while running. |
| `resize(lab)` | After the canvas changed size (the pane was resized). |
| `pointer(event, lab)` | For each pointer event: `{ kind, x, y, buttons, delta }`, `kind` one of `down`, `move`, `up`, `leave`, `wheel`; `x`, `y` in canvas pixels. |
| `key(event, lab)` | For each key going `down` or `up` while the output has focus (click it): `{ kind, key, code, repeat, shift, ctrl, alt, meta }`, with `code` the physical key (`"KeyW"`, `"ArrowLeft"`, `"Space"`). ⌘ shortcuts, Tab and Escape stay with the app. |

It must export `draw` or `setup`. Other listed files can be imported by relative path (`import { HeightField } from "./waves.js"`), and fetched (`await fetch("./data.json")`); files the manifest does not list cannot.

Code several algorithms of an experiment share goes in the experiment's `shared/` folder: list it as `../shared/grid.ts` and import it by that path (`import { Grid } from "../shared/grid.ts"`). The entry module is always the algorithm's own (the first `.js`/`.ts` file in its folder), errors in a shared file are reported as `../shared/grid.ts:line:column`, and saving a shared file re-runs every algorithm that lists it.

## `lab`

| Field | |
|-------|---|
| `canvas` | The `OffscreenCanvas`, sized to the pane in device pixels. |
| `ctx` | A 2D context, made on first use. For WebGL or WebGPU, call `lab.canvas.getContext(...)` in `setup` instead (a canvas has one kind of context). |
| `width`, `height` | The canvas size in pixels. |
| `pixelRatio` | Device pixels per CSS pixel (2 on a Retina display); multiply line widths by it. |
| `time`, `delta`, `frame` | Seconds since start, seconds since the last frame, frames drawn. Time stops while paused. |
| `params` | The parameters' current values by name, as the manifest's `[[params]]` declare them: numbers, booleans, `"#rrggbb"` colours, and a `choice`'s option text (`lab.params.heuristic === "Octile"`). |
| `pointer` | `{ x, y, down, inside }`, updated before `pointer(...)` is called. |
| `keys` | A `Set` of the physical keys held (`lab.keys.has("KeyW")`), updated before `key(...)` is called. |

## WebGL

For GPU drawing in a sketch, make a WebGL2 context in `setup` instead of using `lab.ctx` (a canvas has one kind of context):

```ts
let gl: WebGL2RenderingContext;
export function setup(lab: Lab) {
  // preserveDrawingBuffer keeps the last frame readable between frames,
  // which is when snapshots and thumbnails capture the canvas.
  gl = lab.canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: true })!;
}
export function draw(lab: Lab) {
  gl.viewport(0, 0, lab.width, lab.height);   // the canvas follows the pane's size
  // ...
}
```

Rendering into float textures needs `gl.getExtension("EXT_color_buffer_float")`. Shaders write display-ready colours, as in the shader runtime.

## Where it runs, and what that means

The module runs in a dedicated worker, not in the page: a slow or looping sketch cannot freeze the interface, Pause and Restart always work (Restart starts a fresh worker), and the sketch has no access to the page or the app's own commands. Workers have no DOM: draw on `lab.canvas`, and use `OffscreenCanvas` for scratch images.

- **Logs:** `console.log`, `info`, `warn`, `error` go to the app's console (at most 200 lines a second).
- **Errors:** an exception (or a module that does not load) stops the sketch and shows `file:line:column: message` over the pane and in the console. Save a fix and it runs again.
- **Editing:** saving a listed file re-runs the sketch in a fresh worker with the current parameter values.
- **Snapshots and thumbnails** capture the canvas. **Recording** is for GPU output and is not available for web sketches.
- **Frame time** in the status bar is the time `draw` took.

## TypeScript

Sketch files ending in `.ts` or `.mts` are TypeScript. When the worker loads one, the app strips its types (with oxc) and serves JavaScript: annotations, interfaces, type aliases and `import type` go, `enum`s become objects. Imports between `.ts` files work as written (`import { HeightField } from "./waves.ts"`). Types are **not checked** when the sketch runs; for that, reference the sketch types in `sdk/web/simlab.d.ts` (the template does) and let your editor or `tsc` check them:

```ts
/// <reference path="../../../sdk/web/simlab.d.ts" />
export function draw(lab: Lab): void { ... }
```

Errors point at the TypeScript: a syntax error is reported as `main.ts:line:column` when the file is served, and a runtime error's position is mapped back through the inline source map the app attaches to the generated JavaScript.
