# The shader runtime

An algorithm with `runtime = "shader"` is GLSL or WGSL that the app compiles and runs on its Metal surface. Your files hold only your logic: the app puts a short prelude in front of them that declares the frame inputs and your parameters.

## Two modes

| Files | Mode | What the app draws |
|-------|------|--------------------|
| A fragment shader only (`.frag`, or a `.wgsl` with `fs_main`) | Full screen | One triangle covering the pane; your fragment shader colours every pixel. |
| A vertex shader too (`.vert`, or `vs_main` in WGSL) | Mesh | A grid plane on y = 0, `[shader] grid` vertices per side and `size` world units wide, with a depth buffer, seen through an orbit camera. |

Mesh mode can add a background drawn behind the mesh: in GLSL, name a `.frag` file in `[shader] background` (and list it in `files`); in WGSL, add an `fs_background` entry point. The Gerstner Waves seed uses this for its sky.

Drag in the pane to orbit the camera and scroll to zoom. Full-screen shaders can use the camera too (ray marchers); set its starting pose in `[shader] camera`.

### Plane view (2D shaders)

A full-screen shader that draws something flat (a fractal, a function plot) can ask for a plane view instead of the orbit camera: dragging then pans, and scrolling zooms around the pointer.

```toml
[shader]
plane = { center = [-0.6, 0.0], height = 2.6 }   # the point at the pane's centre; plane units the pane's height spans
```

The shader turns a pixel into a plane point with `planePoint(fragCoord)` (GLSL) or `plane_point(position.xy)` (WGSL); the plane's y axis points up in both. One pixel is `planeHeight / iResolution.y` plane units across, handy for anti-aliasing. Re-running after an edit keeps the view. Plane points are 32-bit floats, so zooming stops being sharp below a height of about 1e-4 around points of size 1.


```toml
[shader]
grid = 400          # mesh mode: vertices per side
size = 400.0        # mesh mode: plane size in world units
background = "sky.frag"
camera = { distance = 34.0, yaw = 30.0, pitch = 16.0, target = [0.0, 0.0, 0.0], fov = 50.0 }
# plane = { center = [0.0, 0.0], height = 2.0 }   # full-screen only: pan and zoom instead of orbiting
```

## Buffers: shaders that keep state

A shader is normally a function of time: every frame starts from nothing. Simulations (fluids, reaction-diffusion, cellular automata) and progressive renderers (path tracers that average more samples every frame) need to remember the last frame. `[[shader.buffers]]` gives a shader off-screen images that persist, each drawn by its own pass, as ShaderToy's Buffer A, B, ... do:

```toml
files = ["velocity.frag", "pressure.frag", "image.frag"]

[shader]
steps = 4                 # buffer passes run 4 times per displayed frame; or the name of an int parameter
reset_on = ["params"]     # also start over when a parameter changes; or "camera", or parameter names

[[shader.buffers]]
name = "velocity"         # sampled as `velocity` in every pass
file = "velocity.frag"    # GLSL: the pass's own .frag (listed in files). WGSL: entry point fs_velocity
format = "rgba16float"    # rgba16float (default), rgba32float, rgba8
filter = "linear"         # linear (default) or nearest; rgba32float needs nearest
wrap = "clamp"            # clamp (default) or repeat (a torus)
scale = 0.5               # size relative to the pane (default 1); or width = 256, height = 256
repeat = 1                # runs per step, each reading the last (an iterative solver's iterations)

[[shader.buffers]]
name = "pressure"
file = "pressure.frag"
format = "rgba32float"
filter = "nearest"
repeat = 30
```

How a frame runs:

1. **Steps.** While time moves, every buffer pass runs `steps` times, in manifest order, each pass `repeat` times. A pass draws its whole buffer; it can read every buffer, its own included, and gets the **latest** contents: a buffer listed earlier has already run in this step, one listed later (or the pass's own) shows the previous run. A pass's `fragColor` is the new texel.
2. **The image.** Then the image pass (`main.frag`, or `fs_main`) draws the pane, reading the buffers like any other pass.

A pass's `iResolution` is its buffer's size, and `iMouse` is the pointer in its texels. `iStep` (GLSL) or `frame.time.w` (WGSL) counts steps since the buffers were last cleared: 0 on the first, so a pass can set up its initial state with `if (iStep == 0)`. In the image pass it is the number of steps done, which a progressive renderer divides its sum by.

**Sampling.** In GLSL the buffer's name is a `sampler2D` (a macro, so it cannot also name a variable or be passed to a function: use a macro for helpers, `#define CELL(b, p) texelFetch(b, p, 0)`): `texture(state, uv)`, `textureLod`, `texelFetch(state, ivec2(fragCoord), 0)` and `textureSize(state, 0)` work as written. In WGSL it is a `texture_2d<f32>` named after the buffer with a sampler `<name>_sampler`: `textureSampleLevel(state, state_sampler, uv, 0.0)` or `textureLoad(state, vec2<i32>(position.xy), 0)`. Either way, a pass reads back what a pass wrote at the same coordinates:

- GLSL: sample at `fragCoord / iResolution.xy` (or the `uv` input). Buffers keep ShaderToy's bottom-left origin.
- WGSL: sample at `position.xy / frame.resolution.xy` (top-left origin). In the image pass the `uv` input has a bottom-left origin, so use `position` there.
- In the image pass, sample by coordinates in 0..1 rather than `texelFetch`: snapshots and recordings draw the image at their own size, while the buffers keep the pane's.
- `texture` (and WGSL's `textureSample`) need uniform control flow; inside branches and loops, use `textureLod` or `texelFetch` (`textureSampleLevel`, `textureLoad`).

**Starting over.** The buffers are cleared (to zero) and `iStep` goes back to 0 when the algorithm opens or restarts (**Restart**), when a save re-runs it, when the pane changes size (pane-sized buffers only; fixed sizes keep their state), and on what `reset_on` lists: `"params"` (any change except to the `steps` parameter itself), `"camera"` (orbit, zoom, pan), or the names of particular parameters (`reset_on = ["camera", "bounces"]` restarts a path tracer when its bounces change, but not its exposure). After a reset one step runs even while paused, so the image is never empty. Snapshots and recordings never step or reset anything: they redraw the moment shown.

**Speed.** `steps` runs per displayed frame, so a simulation runs faster on a 120 Hz display than at 60 Hz; tie motion to the step count, not to `iTime`, when that matters. `steps = "speed"` names an `int` parameter (between 0 and 64): 0 holds the simulation still while the image keeps drawing.

**Meshes reading buffers.** In mesh mode the vertex stage samples buffers too, so a simulation can move the mesh: a height field eroding, sand slumping, a cloth's positions. A vertex's grid `uv` is the buffer's 0..1 coordinate (in GLSL, the `fragCoord / iResolution.xy` the buffer pass wrote at). Vertex stages have no derivatives, so sample with `textureLod(height, uv, 0.0)` or `texelFetch` (WGSL: `textureSampleLevel` or `textureLoad`), and use a `.vert` beside the buffers' `.frag` files and the mesh's own `.frag`.

**Thumbnails** of a stateful shader (the reference test, `--example thumbnails`) run it from the start, frame by frame at 60 fps, for the time asked (`--time`).

The **GLSL stateful shader (buffers)** template (**New algorithm**, or `--template glsl-buffers`) is a small heat-diffusion simulation to start from.

## Textures: pictures to sample

`[[shader.textures]]` gives a shader pictures read from PNG files: a photo to filter, a backdrop to refract through glass or raindrops, a pattern to tile.

```toml
files = ["image.frag"]

[[shader.textures]]
name = "photo"                  # sampled as `photo` in every pass
file = "../shared/street.png"   # a PNG in the folder, or the experiment's shared folder
filter = "linear"               # linear (default) or nearest
wrap = "clamp"                  # clamp (default) or repeat
```

- **Sampling** works as for a buffer: in GLSL the name is a `sampler2D` (a macro, with the same limits), in WGSL a `texture_2d<f32>` with a sampler `<name>_sampler`. Every pass sees every picture, buffer passes included. Up to 8 per algorithm.
- **Upright** in both languages with the coordinates buffers use: GLSL `texture(photo, fragCoord / iResolution.xy)` (or `uv`), bottom-left origin; WGSL `position.xy / frame.resolution.xy`, top-left. `textureSize(photo, 0)` is the picture's size in pixels.
- **Blur for free:** pictures come with every mip level, averaged in linear light, so `textureLod(photo, uv, 3.0)` reads an 8×-smaller blur (fractional levels blend between two). With `filter = "linear"` sampling is trilinear.
- **Values** are the file's own (display-ready sRGB, like the colours shaders write): pass them through as they are, or turn them into linear light with `pow(c, vec3(2.2))` before lighting maths.
- A picture is not a source file: it is not listed in `files` and has no code tab. Replacing the PNG (from any program) re-runs the algorithm, as saving a listed file does. A file that cannot be read stops the open with its name in the console.

## Several files

- **GLSL libraries:** a listed `.glsl` file holds functions and constants (no `main`) that the app puts in front of every stage, after its own declarations and in the order `files` lists them. Use it for code several stages, or several algorithms, share (see [Shared files](#shared-files)). GLSL has no `#include`; list the file instead.
- **WGSL:** every listed `.wgsl` file is joined, in order, into one module, so helpers can live in their own file. Entry points (`fs_main`, `vs_main`, `fs_background`) can be in any of them; names must not repeat.

Errors are reported in the file they are in, at that file's line.

### Shared files

Files in an experiment's `shared/` folder can be listed by any of its algorithms as `../shared/<file>`:

```toml
files = ["../shared/scene.glsl", "material.frag"]
```

They show as `shared/scene.glsl` tabs in the code pane, and saving one (in the app or any editor) re-runs every algorithm that lists it. `shared` cannot be an algorithm's folder name. The same works for web sketches (`import ... from "../shared/grid.ts"`) and native programs.

## What your code can use

### GLSL (`#version 450`, Vulkan-style; your own `#version` line is ignored)

| Name | Type | Meaning |
|------|------|---------|
| `iResolution` | `vec3` | Width and height in pixels, pixels per point |
| `iTime`, `iTimeDelta` | `float` | Seconds since start (stops while paused), seconds since the last frame |
| `iFrame` | `int` | Frame number |
| `iStep` | `int` | Buffer steps since the buffers were last cleared (see [Buffers](#buffers-shaders-that-keep-state)) |
| `iMouse` | `vec4` | Pointer x, y in pixels (bottom-left origin), pressed (0/1), inside the pane (0/1) |
| `fragCoord` | `vec2` | Fragment shaders: this pixel, bottom-left origin (ShaderToy convention) |
| `fragColor` | `out vec4` | Fragment shaders: write the colour here |
| `view`, `projection`, `viewProjection`, `inverseViewProjection` | `mat4` | The orbit camera |
| `cameraPosition` | `vec3` | The camera in world space |
| `position`, `uv` | `in vec3`, `in vec2` | Vertex shaders (mesh mode): the grid point and its 0..1 coordinates |
| `keyDown(code)` | `bool` | Whether a key is held (see [Keys](#keys)) |
| `planePoint(pixel)` | `vec2` | The plane point under a pixel (bottom-left origin, like `fragCoord` and `iMouse.xy`); see [Plane view](#plane-view-2d-shaders) |
| `planeCenter`, `planeHeight` | `vec2`, `float` | The plane view: its centre, and the plane units the height spans |
| `KEY_LEFT`, `KEY_UP`, `KEY_RIGHT`, `KEY_DOWN`, `KEY_SPACE`, `KEY_ENTER`, `KEY_SHIFT` | `int` | Key codes |
| each parameter | see below | By its `name` from `[[params]]` |

`gl_FragCoord` itself has a top-left origin (the WebGPU convention). Full-screen fragment shaders may also read `layout(location = 0) in vec2` for a 0..1 coordinate with a bottom-left origin.

### WGSL

| Name | Meaning |
|------|---------|
| `frame.resolution` | Width, height, pixels per point, aspect ratio |
| `frame.mouse` | Pointer x, y in pixels (top-left origin), pressed, inside |
| `frame.time` | Seconds, delta, frame number, buffer step (`w`) |
| `frame.view`, `frame.projection`, `frame.view_projection`, `frame.inverse_view_projection` | The orbit camera |
| `frame.camera` | Camera position (xyz) |
| `key_down(code)`, `KEY_LEFT`, … | Whether a key is held (`u32` codes; see [Keys](#keys)) |
| `plane_point(pixel)` | The plane point under a pixel (top-left origin, like `position.xy` and `frame.mouse.xy`) |
| `frame.plane` | The plane view: centre x, y, and the plane units the height spans |
| `params.<name>` | Each parameter |
| `<buffer>`, `<buffer>_sampler` | Each buffer and its sampler (see [Buffers](#buffers-shaders-that-keep-state)) |
| `VertexInput` | Mesh mode: `@location(0) position`, `@location(1) uv` |

Entry points: `fs_main` (required), `vs_main` (mesh mode), `fs_background` (mesh mode, optional), and `fs_<buffer>` for each buffer (or its `entry`).

### Keys

Click the output to give it focus; while it has it, held keys are visible to the shader. `keyDown(code)` (GLSL) and `key_down(code)` (WGSL) take the classic key codes, as ShaderToy's keyboard texture does: letters `65` (A) to `90` (Z), digits `48` to `57`, numpad digits `96` to `105`, arrows `37` (left), `38` (up), `39` (right), `40` (down), space `32`, enter `13`, shift `16`, control `17`, option `18`. The named constants cover the common ones. ⌘ shortcuts, Tab and Escape stay with the app.

```glsl
if (keyDown(KEY_SPACE)) col = 1.0 - col;
camera.x += (float(keyDown(KEY_RIGHT)) - float(keyDown(KEY_LEFT))) * iTimeDelta;
```

### Parameters

Each `[[params]]` entry becomes a control in the Parameters panel and a uniform:

| `type` | Shader type | Notes |
|--------|-------------|-------|
| `float` | `float` / `f32` | `min`, `max`, `default`, optional `step` |
| `int` | `int` / `i32` | `min`, `max`, `default` |
| `bool` | `int` / `i32` | 0 or 1 (GPU uniforms have no bool) |
| `color` | `vec3` / `vec3<f32>` | `default = "#rrggbb"`; display-ready RGB in 0..1 |
| `choice` | `int` / `i32` | The option's index in `options`, 0 for the first |

`[[presets]]` (named sets of values) work for shaders as for any algorithm; see [manifest.md](manifest.md#presets).

Names must be valid identifiers and must not clash with the names above.

## Colour

Write display-ready (sRGB-encoded) colours, as on ShaderToy: the surface stores what you write and macOS shows it as sRGB.

## Errors

Compile errors appear in the console and over the pane as `file:line:column: message`, with the line counted in your file. An error inside the prelude usually means one of your names clashes with a built-in one.

## Editing

Saving a listed file (⌘S in the code pane, or from any editor) re-runs the shader. Time and the orbit camera (or plane view) carry on where they were, and parameter values stay; buffers start over. If the edit does not compile, the previous version keeps running and the error shows in a banner over it until a save compiles again.

New shader algorithms can start from a template (**New algorithm**, or `simlab-new`): a GLSL or WGSL full-screen shader, a GLSL mesh, or a GLSL stateful shader with a buffer.
