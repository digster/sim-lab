# Sim Lab

A Mac desktop lab for trying out algorithms, materials, graphics effects and simulations. Each algorithm shows its source code next to the output it produces, rendered natively on the GPU, and the source can be in whatever language suits it.

## Status

Everything in [the plan](docs/PLAN.md) is built: the three screens; three runtimes, the `shader` runtime on a native Metal surface, native programs in any language (GPU programs sharing the app's surface, CPU programs sending frames, still images, clips played on a loop) and JavaScript or TypeScript sketches in the web view; parameters, pointer and keyboard input; thumbnails; editing with re-run on save and a live view of the experiments folder; search across algorithms; snapshots and video recording; templates for new experiments and algorithms; side-by-side comparison of two algorithms; and a packaged Mac app. Since then: stateful shaders (buffers kept between frames, as ShaderToy's), pan and zoom for 2D shaders, dropdown parameters and presets, files an experiment's algorithms share, pictures (PNG) for shaders to sample, mesh shaders that read simulation buffers, WebGL2 sketches, a library tour that runs every algorithm in the app, and each experiment's own property tests. The library has grown from 7 experiments to 59.

## The library

Fifty-nine experiments, 241 algorithms, each with an explainer README (open it in the **About** tab). In the app they are filed in seven folders, the groups below, each shown on the first page as a mosaic of its first four experiments' covers ([`experiments/folders.toml`](experiments/folders.toml)).

### Materials and surfaces

How light meets matter: refraction, translucency, thin films, pigments, fibres, relief, glowing heat.

| Experiment | Algorithms |
|------------|------------|
| [Water Rendering](experiments/water-rendering/README.md) | Sum of sines, Gerstner waves, game-style water, FFT ocean, height-field ripples, an ocean in 3D with foam and wakes, waves that break (WebGL2) |
| [Glass](experiments/glass/README.md) | One-bounce refraction, ray-traced glass, dispersion, frosted glass |
| [Jelly](experiments/jelly/README.md) | Wrap lighting, thickness translucency, single scattering, random-walk subsurface |
| [Water on Glass](experiments/water-on-glass/README.md) | Procedural drops, simulated drops (cellular automaton), condensation you wipe |
| [Soap Bubbles](experiments/soap-bubbles/README.md) | Static film, draining film (simulated on the sphere, pops), foam with shared walls |
| [Gemstones](experiments/gemstones/README.md) | Diamond (facets, dispersion), coloured stones (absorption), opal (Bragg diffraction), cat's eye and star (needle scattering) |
| [Iridescent Materials](experiments/iridescence/README.md) | A disc and holographic foil (diffraction gratings), a morpho's wing and a peacock's feather (exact multilayer interference), and a pile of films to play with |
| [Paint and Ink](experiments/paint-and-ink/README.md) | Watercolour on rough paper, ink in absorbent paper (lattice Boltzmann), oil and a brush of 48 hairs, four ways of mixing pigments; they paint by themselves, then hand you the brush |
| [Surface Detail](experiments/surface-detail/README.md) | Normal mapping, parallax mapping, parallax occlusion mapping, ray-marched displacement |
| [Molten Rock and Metal](experiments/molten/README.md) | Heated steel (temper colours, blackbody glow), cooling crust, flowing lava (simulated, drawn as a mesh) |
| [Frost and Ice](experiments/frost-and-ice/README.md) | Frost by aggregation, phase-field dendrite, Reiter's snowflake automaton, path-traced ice block |
| [Fabric and Fur](experiments/fabric-and-fur/README.md) | Velvet (sheen), woven satin (weaves, filtered), hair (Marschner), shell fur |
| [Shading Models](experiments/shading-models/README.md) | Blinn-Phong, Cook-Torrance GGX, anisotropic GGX, clear coat, thin-film iridescence |

### Light and rendering

How a picture is made: light transport, lenses, skies, curved space, light in 2D, scenes learned from photographs, and filters on finished images.

| Experiment | Algorithms |
|------------|------------|
| [Light Transport](experiments/light-transport/README.md) | Direct lighting, path tracing, next-event estimation with MIS |
| [Sky and Atmosphere](experiments/sky/README.md) | Preetham analytic sky, single scattering (Nishita), multiple scattering with lookup tables and ozone (Hillaire), volumetric clouds |
| [2D Global Illumination](experiments/gi-2d/README.md) | Brute-force rays, jump-flood distance field with sphere tracing, Radiance Cascades; paint lights and walls |
| [Black Holes](experiments/black-holes/README.md) | Flat space, thin-lens deflection, Schwarzschild geodesics (photon ring, lifted disk, Doppler beaming) |
| [Inverse Caustics](experiments/inverse-caustics/README.md) | Glass ground so that its light draws a picture: mesh morphing, optimal transport, gradient descent through the light |
| [Camera and Lens Simulation](experiments/lenses/README.md) | A lens bench, the thin lens, real lenses traced glass by glass, lens flare |
| [3D Gaussian Splatting](experiments/gaussian-splatting/README.md) | One scene rebuilt from 42 photographs, live: point cloud, mesh, neural radiance field, Gaussian splats |
| [Image Effects](experiments/image-effects/README.md) | Bilateral, Kuwahara (classic and generalised), edges (Sobel, DoG, XDoG), ordered dithering, CMYK halftone, error diffusion (Python); a before/after divider |

### Simulation

Things that move by physical rules: fluids, air, cloth, jelly, gravity, grains, rock and water, chemistry.

| Experiment | Algorithms |
|------------|------------|
| [Fluid Simulation](experiments/fluid-simulation/README.md) | Stable fluids, GPU fluid, Lattice Boltzmann, SPH particles, 3D smoke (a volume in a 2D buffer, ray-marched with self-shadowing) |
| [Wind Tunnel](experiments/wind-tunnel/README.md) | Potential flow (Joukowski, Kutta), Navier-Stokes grid, Lattice Boltzmann on the GPU, a car and a wing in a 3D tunnel |
| [Cloth](experiments/cloth/README.md) | Explicit springs, Verlet relaxation, XPBD, implicit Euler with conjugate gradients; cloth that lies on itself, is cut and torn, and is sewn into clothes for a figure that dances (TypeScript, WebGL2) |
| [Soft Bodies](experiments/soft-bodies/README.md) | Mass-spring lattice, shape matching, XPBD tetrahedra with volume constraints; grab, throw and squash a jelly cube (TypeScript, WebGL2) |
| [N-Body Gravity](experiments/n-body/README.md) | Two galaxies colliding: direct sum, Barnes-Hut (the tree drawn), particle-mesh with FFTs (Python), the direct sum in 3D on the GPU (Rust); six integrators and their errors, the planets (Wisdom-Holman), a star torn by a black hole |
| [Sand and Snow](experiments/sand-and-snow/README.md) | Sandpile height field with avalanches, grains with friction (Rust), snow by the Material Point Method on the GPU (Rust) |
| [Terrain and Erosion](experiments/terrain/README.md) | Fractal noise (value, gradient, ridged, domain-warped), thermal erosion, hydraulic erosion (virtual pipes, in 3D with the water), droplet erosion (Python) |
| [Pattern Formation](experiments/pattern-formation/README.md) | Gray-Scott reaction-diffusion, Life-like cellular automata, multi-scale Turing patterns, Physarum |

### Maths, geometry and algorithms

Chaos, fractals, surfaces from fields, mazes and paths, and worlds made by rule.

| Experiment | Algorithms |
|------------|------------|
| [Chaos](experiments/chaos/README.md) | Double-pendulum swarm, Lorenz attractor (WebGL2), bifurcation diagram with its Lyapunov exponent, Lyapunov fractal, strange-attractor density (C, the first C program) |
| [Fractals](experiments/fractals/README.md) | Mandelbrot set, Julia sets, Mandelbulb, Buddhabrot |
| [Isosurfaces](experiments/isosurfaces/README.md) | Sphere tracing (GLSL), marching tetrahedra, surface nets, dual contouring (TypeScript, WebGL2); blobs, a machined part with sharp edges, a gyroid |
| [Maze Generation](experiments/maze-generation/README.md) | Depth-first, Prim, Kruskal, Wilson (uniform), Eller, recursive division; coloured by distance, solved, texture measured |
| [Grid Pathfinding](experiments/grid-pathfinding/README.md) | Dijkstra, A*, greedy best-first, Jump Point Search |
| [Procedural Worlds](experiments/procedural-worlds/README.md) | Wave Function Collapse (draw on the sample), a flat planned and furnished by constraints, a shape grammar for buildings, a city by cutting |

### Engineering and forces

Things people build, and what they have to bear: bridges, breaking walls,
forged and cast metal, magnets, robot arms.

| Experiment | Algorithms |
|------------|------------|
| [Destruction and Fracture](experiments/destruction/README.md) | Pre-cut Voronoi pieces, breakable bonds, finite elements with cracks |
| [Bridge Engineering](experiments/bridges/README.md) | Forces at rest (direct stiffness), a bridge in motion (lorries, bumps, and the jolt when a member snaps), shape annealing |
| [Metalworking](experiments/metalworking/README.md) | Bending a bar (springback), the forge, quenching (hardness), casting |
| [Magnetism](experiments/magnetism/README.md) | Magnets and filings, magnet and coil, eddy currents, motors, levitation |
| [Robot Arms](experiments/robot-arms/README.md) | Cyclic coordinate descent, Jacobian methods, FABRIK, path optimisation, planning in joint space, a six-axis arm in 3D |

### Life and crowds

Many small things that follow simple rules, and what comes of it: flocks,
ant trails, evolving creatures, forests, traffic, cities.

| Experiment | Algorithms |
|------------|------------|
| [Flocking and Crowds](experiments/flocking/README.md) | A murmuration in 3D, schooling fish, an evacuation, passing without bumping (ORCA) |
| [Evolving Creatures](experiments/evolving-creatures/README.md) | Genetic algorithm, CMA-ES, MAP-Elites; creatures of muscles learn to walk |
| [Procedural Plants](experiments/plants/README.md) | L-systems, space colonisation, reaching for light, a forest |
| [Self-Organising Cities](experiments/cities/README.md) | Desire paths, centres and land prices, street networks, a town that grows in 3D |
| [Ant Colonies](experiments/ants/README.md) | Foraging trails, the double bridge, division of labour, ant colony optimisation |
| [Artificial Ecosystem](experiments/ecosystem/README.md) | Eaters and eaten (equations), waves of pursuit, an evolving world |
| [Phantom Traffic Jams](experiments/traffic-jams/README.md) | Drivers and cruise control, optimal velocity, Nagel-Schreckenberg, jamitons |

### Cars

How a car grips, turns, stops, shifts, rides, races and crashes, built up
from one tyre to a car made of nodes and beams as BeamNG builds its cars.
All are TypeScript sketches; every one opens already driving (a scripted
driver, until W A S D take over in the ones you can drive).

| Experiment | Algorithms |
|------------|------------|
| [Tyre Models](experiments/tyres/README.md) | Linear tyre, brush model, Magic Formula (Pacejka), LuGre friction; one tyre on a test rig |
| [Vehicle Handling](experiments/handling/README.md) | Kinematic bicycle, linear bicycle, single-track with Magic Formula tyres, two-track with anti-roll bars; skidpad, lane change, a small circuit |
| [Braking and ABS](experiments/braking/README.md) | No ABS, threshold braking, rule-based ABS, slip controller; split surfaces, a swerve, brakes that fade |
| [Gears](experiments/gears/README.md) | Involute gear pair, layshaft gearbox (synchronisers, an H pattern), planetary gear set |
| [Transmissions](experiments/transmissions/README.md) | Manual (a clutch you work), torque-converter automatic, dual-clutch, CVT, electric with one gear |
| [Differentials](experiments/differentials/README.md) | Open, locked, limited-slip, torque vectoring; one side on ice, a hairpin |
| [Drive Layouts](experiments/drive-layouts/README.md) | Front-, rear- and all-wheel drive, all-wheel drive on demand; launches, power in a corner, lift-off, a lap |
| [Suspension](experiments/suspension/README.md) | Quarter car, skyhook, half car, full car in 3D (WebGL2) |
| [Game Car Physics](experiments/game-car/README.md) | Arcade, raycast vehicle, raycast with a tyre model and gearbox; a 3D circuit with hills, a ramp, a kerb and a banked end (WebGL2) |
| [Racing Line](experiments/racing-line/README.md) | Centre line, shortest path, minimum curvature, minimum lap time; drag the track's corners |
| [Crash and Crumple Zones](experiments/crash/README.md) | Rigid body, elastic beams, elastic-plastic beams (BeamNG's spring, damping, deform and break); into a wall in slow motion |
| [Soft-Body Car](experiments/soft-body-car/README.md) | A 3D car of nodes and beams at 2,000 steps a second on ray wheels, on beam suspension with node wheels, and on pressure wheels that burst (WebGL2) |

They are written in WGSL, GLSL, Rust, Python, C, JavaScript and TypeScript, across all three runtimes; most are made to be compared side by side (**Compare with…**).

- Plan: [docs/PLAN.md](docs/PLAN.md)
- Architecture: [ARCHITECTURE.md](ARCHITECTURE.md)
- Manifests (`experiment.toml`, `algorithm.toml`): [docs/manifest.md](docs/manifest.md)
- Writing shader algorithms: [docs/shader-runtime.md](docs/shader-runtime.md)
- Writing native programs (Rust, C/C++, Python, anything): [docs/native-programs.md](docs/native-programs.md)
- Writing web sketches (JavaScript or TypeScript on a canvas): [docs/web-runtime.md](docs/web-runtime.md)
- The packaged app and its checklist: [docs/packaged-app.md](docs/packaged-app.md)
- Pitfalls found so far: [LEARNINGS.md](LEARNINGS.md)
- The P0 prototype that proved the native output pane: [prototype/README.md](prototype/README.md)

## Requirements (macOS)

- Xcode (for Metal) and its command line tools
- Rust 1.92 or newer, via rustup
- Node 24 and pnpm 10
- Google Chrome, for the end-to-end interface tests
- For the native algorithms: uv (Python), the Rust toolchain, and a C compiler (`cc`, from Xcode's command line tools); algorithms whose tools are missing say so on their card
- For video recording and video output: ffmpeg (`brew install ffmpeg`); everything else works without it

## Run it

Development, with the interface hot-reloading from the Vite dev server:

```bash
scripts/dev.sh
```

A release build with the interface bundled into the app:

```bash
scripts/run.sh
```

The Mac app and a disk image, with the Tauri CLI: `target/release/bundle/macos/Sim Lab.app` and `target/release/bundle/dmg/` (add `--smoke` to open the app the way Finder does and run the smoke check inside it; see [docs/packaged-app.md](docs/packaged-app.md)):

```bash
scripts/package.sh
```

The library is the repository's `experiments/` folder unless `SIMLAB_EXPERIMENTS` points elsewhere (see [.env.example](.env.example)). The interface also runs in a plain browser against a mocked core, which is handy for interface work:

```bash
pnpm --dir app/ui dev
```

## Add an experiment

**New experiment** in the gallery and **New algorithm** on an experiment's page create the folders from templates (GLSL or WGSL full-screen shader, GLSL mesh, GLSL stateful shader with buffers, Rust GPU program, Python frames program, Python video clip, JavaScript or TypeScript canvas sketch); each runs as soon as it is created, and comes with a `README.md` to fill in: every experiment and algorithm explains itself (what it is, how it works, its parameters, what to look for). The same from a terminal:

```bash
cargo run -q -p simlab-core --bin simlab-new -- experiment "Reaction Diffusion" --tag simulation
```

```bash
cargo run -q -p simlab-core --bin simlab-new -- algorithm reaction-diffusion "Gray-Scott" --template python-frames
```

Add `--folder <id>` to `simlab-new experiment` to file the new experiment in a gallery folder (`simulation`, `cars`, …; the ids are in `experiments/folders.toml`).

By hand: an experiment is a folder with an `experiment.toml`; each subfolder with an `algorithm.toml` is one of its algorithms, and an optional `shared/` folder holds files its algorithms share (listed as `../shared/<file>`). To file it in a gallery folder, add its folder name to that folder's `experiments` in `experiments/folders.toml`. The app watches the folder, so new and changed files show up without pressing **Reload**.

```
experiments/water-rendering/
├─ experiment.toml        # title, description, tags, cover
├─ sum-of-sines/
│  ├─ algorithm.toml      # language, runtime, output, files, params, [shader]
│  ├─ waves.wgsl
│  └─ thumbnail.png       # optional; the camera button in the output pane makes one
└─ gerstner-waves/
   ├─ algorithm.toml
   ├─ water.vert
   ├─ water.frag
   └─ sky.frag
```

Manifests are validated strictly: unknown keys, missing files, bad parameter ranges and wrong runtime/output pairs show up on the algorithm's card and in the pane instead of failing silently. [docs/manifest.md](docs/manifest.md) is the reference for both files (parameters, dropdowns, presets, shared files); [docs/shader-runtime.md](docs/shader-runtime.md) lists what shader code gets from the app.

## Read, edit, re-run, capture

- **Read** an algorithm's explainer in the **About** tab of the code pane, where it opens; the experiment's own README is on its page, below the algorithms. Links work as on GitHub, inside the app: a link to another algorithm's README opens that algorithm, a link to a source file opens its tab, web links open in your browser, and images beside the README show inline. Pick a code tab and the next algorithm opens on its code; pick **About** and it opens on its README again. A README edited on disk updates in place without re-running anything.
- **Edit** any file the manifest lists in the code pane and press ⌘S: the algorithm re-runs with the current parameter values. Edits saved from another editor re-run it too. A shader keeps its clock and camera across re-runs, and when an edit does not compile, the last version that did keeps running under an error banner. Unsaved edits are kept per algorithm until the app quits; **Revert** drops them.
- **Snapshot** saves the output as a PNG and **Record** saves an MP4 (60 fps, at most 1920 px on the longer side; needs ffmpeg). Both go to `~/Pictures/Sim Lab/`, or to `SIMLAB_CAPTURES`.
- **Folders** gather related experiments on the gallery's first page; open one to see its experiments in order. **New folder** on the first page and **Edit folder** on a folder's page choose its title, description and experiments (ticked in the order to show them; an experiment is in one folder at most, so ticking one moves it), and delete it (its experiments go back to the first page). **New experiment** on a folder's page files the new experiment there. Folders are kept in `experiments/folders.toml` ([reference](docs/manifest.md#folderstoml)); nothing moves on disk.
- **Search** in the gallery covers experiments and algorithms (titles, descriptions, languages, tags), inside folders too: results come back flat, each card labelled with its folder, and folders whose own title or description match come first. The tag chips filter both too. A long list of tags folds to its first two rows (**Show N more** opens the rest), and a tag picked from the folded part stays in view next to **All**.
- **Keys**: click the output to give it focus, and keys go to the algorithm (shaders read `keyDown(code)`, programs get key lines, sketches a `key` callback). ⌘ shortcuts, Tab and Escape stay with the app.
- **Compare** two algorithms of an experiment side by side: pick one in **Compare with…** on the output toolbar. Each keeps its own parameters; pause, restart and (linked) camera drags and keys apply to both. Escape or **Exit comparison** returns to the code.

## Tests

Everything at once (Rust format, lint and tests; Python SDK tests; the experiments' own property tests, such as Barnes-Hut matching the direct sum or every maze being a spanning tree; interface lint, types, unit and end-to-end tests):

```bash
scripts/check.sh
```

Add `--smoke` to also run the desktop app's smoke check, which opens the real window for about a minute and a half: it verifies the native output pane by geometry and by pixels, then live editing, recording and snapshots on a temporary experiment it removes afterwards, the web seed, a side-by-side comparison of a shader and a native program, and the native seeds:

```bash
scripts/check.sh --smoke
```

The **library tour** opens every algorithm in the real app, the way a person would (folder, experiment, algorithm), and checks that each one runs, shows a picture and keeps its frame rate: shaders compiled on Metal, sketches in WKWebView, native programs built and drawing (about twenty-five minutes for all 241, more when native programs build for the first time). Each capture lands in `smoke-output/tour/` to look at. Give experiments or `experiment/algorithm` pairs to visit only those; `scripts/check.sh --tour` runs it after the other checks:

```bash
scripts/tour.sh
```

```bash
scripts/tour.sh glass,fractals/mandelbrot
```

Off the Mac, in a Linux container such as a Claude Code cloud session, `scripts/check-cloud.sh` runs what can run there: the Rust tests of the core, the renderer and the SDK (GPU tests on SwiftShader, the software Vulkan driver that comes with the container's Chromium), the Mac crates type-checked and linted for `aarch64-apple-darwin`, the Python SDK tests and the interface's tests (on the pre-installed Chromium). The app itself, its smoke check and native Rust or C/C++ programs still need the Mac:

```bash
scripts/check-cloud.sh
```

Seed shaders are compared with reference images (written only on a Mac; compared everywhere). Off the Mac, a few shaders that cannot match Metal on another GPU are compared more loosely or only checked for a non-blank image (`OFF_METAL` in `app/render/tests/seed_shaders.rs`). After an intended visual change:

```bash
SIMLAB_UPDATE_REFERENCE=1 cargo test -p simlab-render --test seed_shaders
```

Thumbnails for shader algorithms can be rendered without opening the app:

```bash
cargo run -p simlab-render --example thumbnails -- --force
```

## Repository layout

| Path | What |
|------|------|
| `app/core` | `simlab-core`: manifests, the experiment library, parameter values, the runner, templates (`simlab-new`), the folder watcher, the video encoder. No Tauri, no GPU. |
| `app/render` | `simlab-render`: the shader runtime, blits and captures; runs off-screen in tests. |
| `app/shell` | `simlab-app`: the Tauri desktop app, native output layer, compositor, commands. |
| `app/ui` | The interface: React, TypeScript, Vite, Tailwind, CodeMirror. |
| `sdk/rust` | `simlab-sdk` (`simlab`): helper for native Rust programs; the app uses its surface, rendezvous, protocol and frame-file code too. |
| `sdk/python` | `simlab` for Python programs (params, events, frames), managed with uv. |
| `sdk/c` | `simlab.h` for C and C++ programs (shared surfaces, frames). |
| `experiments` | The library. |
| `scripts/headless` | Running an experiment without the app (shaders, native programs, sketches), to check and picture it; see its README. |
| `prototype` | P0, the throwaway prototype of the native output pane. |

## License

[MIT](LICENSE)
