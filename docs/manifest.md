# Manifests

The library is a folder of experiments; each experiment is a folder of algorithms. Two small TOML files describe them. Both are read strictly: an unknown key (a typo such as `defualt`) is an error on the card, never silently ignored. Problems show on the experiment's or algorithm's card and in the output pane.

```
experiments/fractals/
├─ experiment.toml
├─ README.md               # the experiment's explainer
├─ shared/                 # optional: files its algorithms share
│  └─ palette.glsl
├─ mandelbrot/
│  ├─ algorithm.toml
│  ├─ README.md            # the algorithm's explainer
│  ├─ mandelbrot.wgsl
│  └─ thumbnail.png
└─ julia-set/
   └─ ...
```

## `experiment.toml`

| Key | Required | Meaning |
|-----|----------|---------|
| `title` | yes | Shown on the gallery card and the experiment page. |
| `description` | | One or two sentences under the title. |
| `tags` | | Filters in the gallery, e.g. `["simulation"]`. Lower case, except acronyms and names (`"FFT"`, `"Monte Carlo"`), since the gallery capitalises each word and would show `fft` as "Fft". Reuse an existing tag before adding a near-synonym (`anisotropy`, not also `anisotropic`). Tags that differ only in case count as one. |
| `cover` | | Folder name of the algorithm whose thumbnail is the experiment's; default: the first with one. |

## `algorithm.toml`

| Key | Required | Meaning |
|-----|----------|---------|
| `title` | yes | |
| `description` | | Shown on the card and above the code. |
| `language` | yes | Free text for the chip: `glsl`, `wgsl`, `rust`, `python`, `javascript`, `typescript`, ... |
| `runtime` | yes | `shader` ([docs](shader-runtime.md)), `native` ([docs](native-programs.md)) or `web` ([docs](web-runtime.md)). |
| `output` | yes | `surface` (shader, native), `frames`, `image`, `video` (native), `canvas` (web). |
| `files` | yes | Source files, in tab order. Relative to the folder, or `../shared/<path>` for a file in the experiment's shared folder. |
| `build`, `run` | native | Commands run in the folder. |
| `params` | | `[[params]]` tables: the controls under the output. |
| `presets` | | `[[presets]]` tables: named sets of parameter values. |
| `shader` | | `[shader]`: options of the shader runtime: mesh `grid` and `size`, orbit `camera`, `background`, a 2D `plane` view, `[[shader.buffers]]` with `steps` and `reset_on` for state kept between frames, `[[shader.textures]]` for pictures (PNG) to sample ([docs](shader-runtime.md)). |
| `tags` | | Searchable, like the experiment's. |
| `order` | | Sort key within the experiment (lower first, then by title). |
| `thumbnail` | | Image file; default `thumbnail.png` (or `.jpg`, `.webp`). The camera button in the output pane makes one. |

### Parameters

```toml
[[params]]
name = "feed"            # identifier: the uniform's name, the key in SIMLAB_PARAMS and lab.params
label = "Feed rate"      # optional; shown instead of the name
type = "float"
min = 0.01
max = 0.1
default = 0.055
step = 0.0005            # optional
```

| `type` | Keys | Control | Shaders get | Programs and sketches get |
|--------|------|---------|-------------|---------------------------|
| `float` | `min`, `max`, `default`, `step` | Slider | `float` | number |
| `int` | `min`, `max`, `default` | Slider in whole steps | `int` | number |
| `bool` | `default` | Checkbox | `int`, 0 or 1 | `true` / `false` |
| `color` | `default = "#rrggbb"` | Colour picker | `vec3`, display-ready RGB in 0..1 | `"#rrggbb"` |
| `choice` | `options = ["A", "B"]`, `default = "A"` | Dropdown | `int`, the option's index (0 for the first) | the option's text, `"B"` |

A `choice` suits a mode or a method: `options = ["Manhattan", "Octile", "Euclidean"]`. In a shader, compare with the index (`if (heuristic == 1)`), in the order the options are listed.

### Presets

```toml
[[presets]]
name = "Coral"
values = { feed = 0.0545, kill = 0.062 }

[[presets]]
name = "Mitosis"
values = { feed = 0.0367, kill = 0.0649, show = "Gradient" }
```

With presets, a **Preset** dropdown sits above the parameters. Picking one sets the values it lists and leaves the others as they are; it reads **Custom** once the values no longer match any preset. Each value must fit its parameter as written (in range, an offered option).

### Shared files

An experiment's `shared/` folder holds files several of its algorithms use. An algorithm lists one as `../shared/<path>`; it shows as a `shared/<path>` tab and saving it re-runs every algorithm that lists it. Shaders use `.glsl` libraries and joined `.wgsl` files ([docs](shader-runtime.md#several-files)), sketches import them (`import { Grid } from "../shared/grid.ts"`, [docs](web-runtime.md)), native programs open them by that relative path. `shared` cannot be an algorithm's folder name.

## Explainers

Every experiment and algorithm folder has a `README.md`: the problem or idea, how it works (pointing into the files), what each parameter does, what to look for, limits and references. The app shows it in the **About** tab and on the experiment's page; relative links between READMEs and to source files work in the app as on GitHub.
