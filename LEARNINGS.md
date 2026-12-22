# Learnings

Things this codebase has taught us that are easy to get wrong.

## Web page coordinates are not web view coordinates (macOS 26+)

Tauri's default title bar style (`Visible`) turns on `NSFullSizeContentViewWindowMask`, so the WKWebView extends under the title bar. Since macOS 26, WebKit then starts the page viewport below the title bar and reports the gap as `WKWebView.obscuredContentInsets` (32 pt on the owner's Mac). A rect from `getBoundingClientRect()` must have that inset added before it is used as a web view (AppKit) rect.

Symptom when forgotten: a native layer placed from DOM coordinates sits exactly one title-bar height too high, while every check that compares "native frame" with "DOM rect" still passes, because both share the same wrong origin. Only a test that crosses the boundary catches it: click a known point on the native layer and read where the page says the click landed. See `prototype/app/src/native_layer.rs` (`viewport_origin`) and the pointer checks in `prototype/app/src/selftest.rs`.

## A hidden window gets no drawables

When the window is not visible (screen locked, display asleep, another Space, fully covered), Core Animation hands out no drawables and WebKit stops delivering input. wgpu 30 checks `NSWindow.occlusionState` before asking for one and returns `Occluded`, so the render loop does not hang, but it produces nothing: sleep briefly and keep handling commands. GUI self-checks must refuse to run in that state rather than report failures. (P0's notes said the loop blocks forever; reading wgpu-hal showed the occlusion check.)

## Check visuals without Screen Recording permission

`screencapture -l <window>` fails ("could not create image from window") unless the launching app has Screen Recording permission. Don't depend on it: capture each layer from its owner instead. The compositor re-renders its frame offscreen and reads it back; WebKit's `takeSnapshot` renders the page. Composite them yourself. See `prototype/app/src/capture.rs`.

## WebKit snapshots are in page coordinates, whatever their size

With an obscured inset (the title bar, see above), `takeSnapshotWithConfiguration(nil)` returns an image the size of the whole web view, yet draws the page viewport from the image's top edge and leaves the inset as transparent rows at the bottom. Inferring the coordinate space from the image size puts everything one inset off. Place the snapshot at the viewport origin.

## Activation is cooperative (macOS 14+)

While the user is working in another app, `NSApplication.activate()` is declined. A test window can then sit behind the user's window, get its drawables throttled (single-digit fps), and have synthetic clicks via `NSWindow.sendEvent` spent on activation instead of reaching WebKit. For automated GUI checks: raise the window to the floating level without activating, gate on a measured frame rate, and when the app is inactive deliver mouse events straight to the web view's `mouseDown:` / `mouseDragged:` / `mouseUp:`.

## Mach rendezvous names

`bootstrap_check_in` with a fresh, per-process name works for unprivileged, non-launchd processes (it is what Chromium's `MachPortRendezvousServer` does). Include the PID in the name so two app instances do not collide.

## Scroll methods return Promises in current browsers

`element.scrollIntoView()` (and other scroll methods) now return a Promise in Chrome. An expression-bodied React effect such as `useEffect(() => el.scrollIntoView(), [x])` then returns that Promise as its "cleanup", and React throws `destroy is not a function` when the component unmounts, blanking the screen. Give effects block bodies.

## WebKit takes PointerEvent.buttons from the hardware

In WKWebView, `buttons` on pointer events comes from the real mouse state (`NSEvent.pressedMouseButtons`), not from the event. Programmatic drags (tests, accessibility tools) arrive with `buttons = 0`. Track the pressed state from `down`/`up`/`leave` events instead (see `pointer_input` in the compositor).

## Vite allows one dev server per project

Vite 8 refuses to start a second dev server for the same project ("Found another Vite dev process"). Playwright's `webServer` therefore reuses the running `pnpm dev` (`reuseExistingServer`) on the same port instead of starting its own.

## Playwright matches accessible names by substring

`getByRole("region", { name: "Output" })` also matches "Output section". Use `exact: true` when names share a prefix.

Locators are re-resolved on every use, so one found by a name that a click changes ("Show 12 more" → "Show less") finds nothing after the click. Locate such toggles by something stable, such as `button[aria-expanded]`.

## glam 0.34 moved its camera functions

`Mat4::look_at_rh` and `Mat4::perspective_rh` are gone. Use `glam::camera::rh::view::look_at_mat4` and a projection from `glam::camera::rh::proj::<api>`. wgpu's clip space (Y up, depth 0..1) is glam's `directx` convention, not `vulkan` (Y down).

## Apps started from Finder have a minimal PATH

A GUI app inherits `/usr/bin:/bin:/usr/sbin:/sbin`, not your shell's `PATH`, so `cargo`, `uv` and Homebrew tools look missing. The runner reads the login shell's `PATH` once (`$SHELL -l -c 'printf %s "$PATH"'`) and adds the usual tool folders (`simlab_core::runner::login_path`).

## Sampling the depth buffer while testing against it

A pass can test against a depth texture and sample it in the shader at the same time if the depth attachment is read-only (`depth_ops: None`). Game-Style Water draws its water that way, reading scene depth for water thickness.

## Show only finished frames from another process

With one shared surface, the app can sample while the program is still drawing (tearing). The fix is two surfaces per generation and a "buffer N is finished" message after the program waits for its GPU work; the app shows only finished buffers.

## Orthographic views put the sun glint everywhere

With one view direction for every pixel (a top-down render), a sun in the mirror direction makes every facet of the right tilt glint, so the whole frame sparkles. Put the sun behind the viewer, or use a perspective view so glints stay in a band.

## TypeScript integers from Rust

ts-rs maps `i64`/`u64` to `bigint`, but JSON carries plain numbers. Annotate such fields `#[ts(type = "number")]`.

## FSEvents reports resolved paths

On macOS `/tmp` and `/var` are symlinks into `/private`, and FSEvents (through `notify`) reports the resolved form. Stripping the watched root from an event path fails unless the root is canonicalized first; `LibraryWatcher` tries the resolved root, then the original. The same applies anywhere two paths are compared (the scaffold resolves both before making the SDK path relative). A folder's own creation is reported under its name too, so ignored folders (`target`, `.venv`, …) are matched in any position, the last included.

## A watcher must not react to what a build writes

Re-running an algorithm whenever anything in its folder changes loops: the build writes `target/`, `uv sync` may rewrite `uv.lock`, and each write would trigger another build. Only files the manifest lists and `algorithm.toml` re-run an algorithm (`Library::affected`); everything else just refreshes the library.

## CodeMirror update listeners see your own dispatches

An `EditorView.updateListener` fires for every document change, including text the app sets (a reload from disk, a revert). Treating those as typing stores the disk text as a "draft", and the next outside change then looks like an unsaved edit. Tag programmatic changes with `Transaction.remote.of(true)` and skip them in the listener (`CodePane.tsx`).

## State announcements carry no frame rate

The compositor announces a state change at once (`OutputStatus::state`, fps 0) and measures the frame rate only in its half-second reports. A check that a re-run "keeps running at speed" must wait for the next report rather than read the status right after the load.

## Size-dependent caches see two sizes while recording

Recording draws each moment a second time at the video's size (even dimensions, capped at 1920 px), between display frames at the pane's size. A cache holding one size-dependent resource (the shader runtime's depth buffer) would reallocate twice a frame; it keeps two.

## ffmpeg converts RGB with the SD matrix unless told

Raw RGB piped into ffmpeg and encoded as yuv420p uses the BT.601 matrix by default, and players then guess. Convert with `scale=out_color_matrix=bt709:out_range=tv` and tag `-colorspace/-color_primaries/-color_trc bt709` so the video shows the pane's colours. H.264 also needs even dimensions.

## Keyboard shortcuts on a screen with an editor

The algorithm screen's Escape (leave focus mode, then go back) must ignore keys typed in the editor or form fields, or Escape in CodeMirror navigates away from unsaved work. Check `event.target.closest("input, textarea, select, .cm-editor")`.

## Biome cannot see a control passed as children

`lint/a11y/noLabelWithoutControl` flags a `<label>` that wraps `{children}`, even when the child is an input. Give the control an id and the label `htmlFor` (the dialogs' `Field` passes ids to a render function), which also lets the hint be tied with `aria-describedby`.

## Anything painted behind a pane hides the native output

The native layer shows through the page only where nothing is painted. A background on any ancestor of an output pane (a column's `bg-*`, a grid used as a divider via `gap-px` over a coloured background) fills the cut-out and covers the layer completely. Geometry checks still pass and input still reaches the output; only a pixel check of the composited window notices. Draw separators as their own elements in the gaps, never as backgrounds behind panes.

## A canvas hands over its drawing once

`canvas.transferControlToOffscreen()` can be called once per `<canvas>`. React's StrictMode runs effects twice in development, and restarts need a fresh worker, so `WebSketch` creates the canvas inside its effect and removes it in the cleanup instead of rendering it with JSX.

## Effects run in declaration order

Within a component, React runs effects in the order they are declared, custom hooks included. `useOutput` opens its algorithm in an effect, and opening logs straight away (the mock synchronously), so the algorithm screen subscribes to the console before calling `useOutput`.

## `false` is not "no children"

`{cond && <X/>}` renders `false`, and `children ?? fallback` keeps the `false`, hiding the fallback. Pass `undefined` (a ternary) when "nothing" should mean "use the default".

## Equal panes need equal borders

Linked cameras send the same pixel coordinates to both panes of a comparison, so the panes must be the same size. A border on only one column (`first:border-l-0`) makes it a pixel narrower. A 1 px grid gap keeps the columns equal.

## Vite's dev client runs inside workers

In development Vite injects its client into worker modules too, and it logs `[vite] connected.`. The sketch worker drops lines starting with `[vite]` so they do not appear as the sketch's output.

## ffmpeg creates the output file when recording starts

A check that waits for "a new MP4" after pressing Stop finds nothing new: the file appeared at Start and is completed after Stop. Watch for the file across the whole start–stop sequence, then wait until ffprobe can read it.

## The wave equation's checkerboard mode

The two-buffer height field (each cell moves toward its four neighbours' average) carries a period-2 checkerboard mode that sharp drops excite. Central-difference slopes cancel it; a ±1-cell Laplacian amplifies it into visible cross-hatching. Measure curvature two cells out (the Height-Field Ripples caustics do).

## Two builds in one folder at once

Two opens of the same native algorithm close together (React's development double-mount, a re-run on save while a build is running) each started a build before learning they had been replaced, and two `uv sync` runs in one folder failed ("failed to remove directory … .venv"). Builds of one folder now take turns, and an open that was replaced while waiting skips its build (`build_lock` in `app/shell/src/program.rs`). It only showed when `uv sync` had real work to do.

## Per-slot request numbers are not unique

Since comparisons, each output slot numbers its opens on its own, so slot 0 and slot 1 can both be at request 3. Anything keyed by request number alone (temp file and folder names) must include the slot too.

## Restart must use the current parameter values

A native program's command was prepared at open, with `SIMLAB_PARAMS` from that moment; restarting reused it. Programs that read parameters only at start (video output renders once) ignored every change. Restart now passes the current values.

## A crate's declared `rust-version` can be wrong

oxc 0.133 declares Rust 1.93 but uses `if let` match guards, which that compiler rejects. Check that a dependency actually builds with the project's toolchain, not just its metadata; oxc is pinned to 0.126.

## Vite rewrites source map comments inside strings

A test that held `//# sourceMappingURL=data:…` in a string literal saw it changed before the test ran: Vite treats the text as a source map comment of the module, wherever it is. Build such strings from parts (`sourcemap.test-data.ts`).

## jsdom's typed arrays are not Node's

In the jsdom test environment, `Uint8Array` comes from jsdom's realm and Node's `TextDecoder` rejects it, so decoding fails silently. Tests of code that only runs in workers or Node use `// @vitest-environment node`.

## Engines do not apply source maps to stacks

`Error.stack` reports positions in the code that ran, not in what it was generated from. TypeScript sketches run reformatted JavaScript, so the worker maps stack positions through the file's inline source map itself before reporting an error.

## Packaging with the Tauri CLI

- The CLI finds `tauri.conf.json` by searching the directory it runs in; run from `app/ui` it finds no app at all, so `scripts/package.sh` runs it from `app/shell`. The build hook runs where its `cwd` says (`"../ui"`, relative to the config).
- A release binary built without the embedded interface falls back to `devUrl` and works as long as the Vite dev server happens to run. Check a packaged build with the dev server stopped.
- `open -n -W --env …` launches an app through LaunchServices with a Finder-like environment (a minimal `PATH`), which is how the packaged app's smoke check proves the login-shell `PATH` lookup works.

## The smoke check cannot read the page back

`window.eval` in Tauri returns nothing, so a smoke check cannot ask the page what it shows. To prove something rendered (a README and its image, say), make it draw a colour found nowhere else (magenta) and count those pixels in WebKit's own snapshot of the page (`capture_page`).

## README links are relative, like on GitHub

The explainers link between folders the way GitHub renders them (`../gerstner-waves/README.md`, `water.vert`), so the HTML keeps them as written and the interface resolves them only when clicked, against the README's folder (`lib/readmeLinks.ts`). Rewriting them when rendering would tie the core to the interface's routes; leaving them unresolved would make the browser try to load `README.md` as a page.

## GPU tests run on a software device in Linux containers

wgpu finds no GPU in a cloud container, but the pre-installed Chromium ships SwiftShader, a Vulkan driver that runs on the CPU (`/opt/pw-browsers/chromium-*/chrome-linux64/vk_swiftshader_icd.json`). With `VK_ICD_FILENAMES` pointing at it, `Gpu::new_headless` opens "SwiftShader Device (Subzero)" and the shader tests run. Most of its seed renders differ from Metal by a mean of 0.0 to 0.8 per channel, so reference images still compare (tolerance 1.5); they are written only on a Mac all the same. A few cannot match on any other GPU (next entry). It cannot filter 32-bit float textures (`FLOAT32_FILTERABLE` is missing), which Metal on Apple silicon can: never rely on that.

## Some seed shaders cannot match Metal on another GPU

Six seed shaders differ from their Metal references on SwiftShader by more than the 1.5 tolerance. Each run is deterministic on a given driver, but the two drivers round differently, and something in these shaders turns a last-bit difference into a different picture. The test used to stop at the first mismatch, so only GPU Fluid showed. Measured in December 2026:

- **`fract(sin(x) * 43758.5453)` hashes** with large `x`. At `x` ≈ 1000 one float32 step is 1e-4, and multiplied by 43758 that moves the hash by a third of its range. GPU drivers' `sin` and their fusing of multiply-adds differ by about that much, so every hashed feature is redrawn at random. Gray-Scott's starting patches grow into an unrelated pattern (46.4; a blank frame is 49.7), and the soap films' bokeh discs move (1.68 and 2.23; Foam 1.35).
- **A hash of a hash** (`hash(p + hash(p) * k)`). Even the sine-free hash12 differs by about 1e-4 between fused and unfused multiply-adds, and the second hash turns that into a new random value. Cooling Crust redraws whole plates (12.6), and Condensation moves some droplets (1.75).
- **A turbulent simulation.** GPU Fluid (1.74) advects with the bilinear sampler every step. SwiftShader filters with full float weights (a hand-written bilinear matches it exactly), and rounding those weights to 8 bits, as hardware samplers commonly do, moves its render by 1.46. Vorticity confinement amplifies the difference over the 240 steps to T = 2: 0.06 with confinement off, 1.46 at the default 0.15, 3.44 at 0.35. A 1e-7 change to one uniform grows about tenfold each half second. The plume matches; the swirls inside it do not.

"Stateful" is the wrong rule for which shaders to exempt: two of the six have no buffers, and about thirty stateful shaders match within 0.8. `OFF_METAL` in `app/render/tests/seed_shaders.rs` lists the six. Off a Mac, each is either compared at 3.0 or, where no tolerance can tell another driver from a broken shader (Gray-Scott, Cooling Crust), only checked for a non-blank image. On a Mac every shader is still compared at 1.5. For a new shader to compare off a Mac, seed its randomness with an integer hash (exact on every GPU) rather than a `sin` hash or a hash of a hash.

## Cross-checking the Mac crates from Linux

`cargo check --target aarch64-apple-darwin` works for the whole workspace, Tauri and objc2 included, except that `objc2-exception-helper` compiles one Objective-C file with `cc`, which gcc cannot target at a Mac. Its file includes no headers, so clang can: `CC_aarch64_apple_darwin=clang CFLAGS_aarch64_apple_darwin=--target=arm64-apple-macos11`. Nothing links, so this proves the code compiles, not that it runs.

## Killed processes can linger as zombies in containers

The runner's process-group test killed a background `sleep` and then found it still alive with `kill(pid, 0)`. It was a zombie: orphans are reparented to PID 1, and the container's PID 1 does not reap them. A liveness check must treat a zombie (`Z` in `/proc/<pid>/stat`) as stopped.

## Stateful shaders: which way up a buffer is

ShaderToy's buffers read back with `texture(buffer, fragCoord / iResolution.xy)` because GL textures and `fragCoord` both start at the bottom. WebGPU textures start at the top, and the app's GLSL `fragCoord` is flipped to a bottom-left origin for the image. Writing a buffer with that flipped `fragCoord` and reading it back the same way gives a vertically mirrored result. Buffer passes therefore define `fragCoord` as `gl_FragCoord` (no flip), and get a `uv` input with a top-left origin (`vs_fullscreen_texel`): rows are stored in fragCoord order and every pass, the image's included, reads back what was written. The pointer still uses the flipped convention so painting lands under it. `app/render/tests/buffers.rs` checks all of this in GLSL and WGSL, at full and half size.

## Captures redraw at another size

Snapshots and recordings draw the current frame again, off-screen, at their own size, between display frames and with time frozen. Anything that reacts to the target size (a pane-sized buffer reallocating, which clears it) must only react when time moves, or every recording frame would wipe the simulation. The image pass of a stateful shader should sample its buffers by 0..1 coordinates, not `texelFetch` at its own pixel, which reads outside a smaller buffer.

## Several steps in one command buffer need several uniform slots

`queue.write_buffer` calls all land before the submitted commands run, so writing a uniform buffer once per step inside one frame leaves every step seeing the last write. Each buffer's frame uniforms have one slot per step, picked with a dynamic offset.


## A GLSL buffer's name is a macro

In GLSL a buffer is declared as a texture and a sampler, and its name is `#define`d to `sampler2D(texture, sampler)` (naga accepts the combined form only there). So a buffer named `dye` cannot also name a local variable (`vec3 dye = …` expands into nonsense, reported as an error in Sim Lab's declarations), and naga cannot take a `sampler2D` as a function parameter. Helpers that read a buffer are macros (`#define CELL(b, p) texelFetch(b, p, 0)`), or functions that name the buffer directly (GPU Fluid's `common.glsl`).

## Emergent systems need checking before they are shipped

Several of the new experiments looked right in code and wrong on screen, and only running them showed it: Lenia's creatures (Orbium) never arose from random starts in about 90 tries (they need their exact shape, so Multi-Scale Turing Patterns took its place); Physarum agents piled up against walls until the map wrapped; a Lattice Boltzmann wake stayed symmetric for 8000 steps until the start had a small ripple; a cosine palette put the far exterior of the Mandelbrot set at full brightness. `scripts/headless/` runs any algorithm without the app and saves a PNG: look at it before committing.

## Float rounding in modulo

`(y − uy) % NY` in 32-bit floats returns exactly `NY` for a tiny negative operand, an index one past the end. Wrap integer indices again after the cast (the Lattice Boltzmann smoke).

## Labels in the smoke check's scripts need real escaping

`click(app, label)` builds JavaScript for `window.eval`. With the label in a single-quoted JS string, an apostrophe ("Cat's Eye and Star") ended the string early, the script failed silently and nothing opened; the library tour reported the algorithm as never starting. Build such scripts with Rust's `{:?}` (a double-quoted literal with escapes) for the CSS selector and again for the JS string around it (`click_script` in `smoke.rs`).

## GLSL buffer names collide with ordinary words

A buffer's name is a `#define` in every pass (see "A GLSL buffer's name is a macro"), so it collides with any identifier of the same name anywhere in the files the pass sees, a shared library's local variable included: `pane`, `smoke` and `fog` each broke a compile in this round (the error points into Sim Lab's generated declarations). Give buffers names nothing else uses (`condensed`, `streaks`), and check the shared files too. A parameter with the buffer's name is caught by the manifest check instead.

## Library order matters

`.glsl` libraries are put in front of each stage in the order `files` lists them, so a library that uses another's functions must come after it (`../shared/tunnel.glsl` before `common.glsl`). The error is an unknown function in the later file.

## Measure claims before writing them

An explainer said next-event estimation with MIS was clearly less noisy than shadow rays alone; measured, the difference was 3 to 7% on this all-matte scene. READMEs state what was measured (`scripts/headless/` and a little NumPy make it quick).

## Particles in lockstep overshoot together

Vectorising a one-at-a-time particle method (Droplet Erosion's raindrops in NumPy) runs thousands of particles in the same step against the same state. A rule that is safe for one particle ("never dig deeper than the drop ahead") is not safe for twenty on one cell: together they dig twenty times as deep, the pit draws in more drops, and heights reached 1e130. Scale each particle's share of a bounded change by how many share its cell that step (`np.bincount` of the cell index). Open boundaries need an anchor too: drops leaving the map left the edge cells with no base level, so the edges cut down without limit until erosion stopped at height 0.

## fBm slopes: gain 0.5 puts the roughness in the finest octave

With lacunarity 2 and gain 0.5, every octave adds as much *slope* as the first (half the height at twice the frequency), so the shading is dominated by the finest octave and the median slope of Terrain's starting range was 36°, steeper than the angle of repose. A gain of 0.4 leaves the big shapes in charge (median 28°). Look at slopes, not heights, when choosing fBm parameters for something that will be lit.

## Shade from interpolated slopes, not slopes of interpolated heights

Upsampling a height grid bilinearly and differentiating per pixel puts a crease at every cell's edge, and a low sun shows each cell as a facet ("dimples"). Take slopes on the grid (central differences) and interpolate those (Droplet Erosion's `render`; the 3D terrain meshes do the same per vertex).

## Neighbour rules on a grid are anisotropic

A talus rule that compares each of eight neighbours with `tan(angle) × distance` lets slopes facing between the grid's directions stand about 8% steeper (the drop to any one neighbour is the slope times the cosine of the angle off downhill), and a poured heap grows as an octagonal pyramid. Measure "too steep" along the slope (a Sobel gradient) and give each neighbour the threshold `tan(angle) × distance × cos(angle off downhill)` (Sandpile's `avalanche.frag`). Thermal Erosion keeps the simple rule; its starting land hides the effect.

## Frictional particles stand in perfect stacks

Grains that cannot roll, placed exactly on top of each other (a spout dropping them in the same spots, a column filled as a lattice), stand as pillars indefinitely: the stacking weights and static friction hold an unstable equilibrium exactly. Randomise where they start (turn and shift the spout's pattern; let a column settle inside a temporary wall), and never jitter particles individually by more than the gap between them, or overlapping neighbours burst apart.

## Keep GPU submissions to a few hundred passes

In Snow's GPU test, one command buffer with 1,500 compute steps (4,500 dispatches) made the device invalid, and the next buffer creation failed with "invalid" rather than a clear error; three submissions of 500 ran fine. Split long runs (the program submits 40 steps a frame).

## The thumbnails example keeps existing pictures

`cargo run -p simlab-render --example thumbnails -- --only <exp>/<alg>` skips an algorithm that already has a thumbnail unless `--force` is given. Rendering a modified copy of an experiment twice (as when checking a camera or a fake pointer press) silently shows the first render the second time; a "fixed" seam looked unfixed until the render was forced. `variant.py` deletes thumbnails in its copy; hand-made copies should too, or pass `--force`.

## naga's GLSL wants matching integer operands

`ivec2 % int` fails to compile ("Operation Modulo can't work with … Vector … and … Scalar"); write `texel % ivec2(b)` (and `/ ivec2(b)` to be safe). Floating-point vector-scalar arithmetic is fine.

## Shader loops: bound them by the radius, and skip work that is zero

Neighbourhood filters written with a fixed loop (−12…12) and `continue` outside the radius pay for the full 625 iterations whatever the radius; bounding the loops by the radius (a uniform-derived bound, which naga accepts) took the bilateral filter from 60 to 120 frames a second. And the generalised Kuwahara filter updated all eight sectors for every pixel though only two have non-zero weight: updating those two took it from 20 to 60.

## Smooth angular windows: mind the period

A window built from cos(2θ) over the whole circle is 1 again at θ = 180°, so a "sector" also takes the pixels opposite it. The generalised Kuwahara filter did this at first, straddled every edge and looked like a plain blur; limit the window to |θ| < 45° (or use a function with the right period).

## Explicit damping limits the step as much as stiffness

In Cloth's explicit springs, a damping of 1 N·s/m on 1.7-gram particles (a decay rate of about 580 per second) made the cloth explode at a step that holds without damping. Damping added "for stability" destabilises an explicit integrator; measure both before quoting a step limit.

## XPBD compliance has units: compare it with the gradient term

A compliance that sounds tiny can still swamp a constraint whose gradient is small. Soft Bodies' tetrahedron volume constraint has Σ w|∇C|² ≈ 0.016 for 13 cm cells; a compliance of 10⁻⁵ (so α/h² ≈ 3.6 at 20 substeps) made it about 0.4% effective and the cube crushed flat. Check α/h² against Σ w|∇C|² for each constraint type before choosing a default.

## Pointer grabs: ease with a time constant, not a fraction per substep

Moving a grabbed particle half-way to the pointer every substep turns each pointer event (a jump of a few centimetres) into a velocity spike of tens of m/s, which a release then keeps: throws flew out of sight. Ease with a time constant (1 − e^(−h/τ)) and cap the speed.

## A cold disk needs its speeds from the disk's actual pull

N-Body's galaxies first set each star's circular speed from the mass inside its radius, as for a sphere. A flat disk pulls differently (up to 7% harder at its edge here), so every star at a given radius started the same radial oscillation, in step with its neighbours: with 50,000 stars the disks showed concentric rings within a few time units (hidden by noise at 2000). Measuring the pull around circles (`inwardPull`) and interpolating fixed it. Any equilibrium start (disks, orbits, fluids at rest) should be balanced against the forces the simulation will actually apply.

## Ports that share a seeded sequence must not draw extra numbers from it

The Rust port of N-Body's galaxies drew heights for the first galaxy's stars from the shared generator, which shifted every number the second galaxy drew: its stars no longer matched the TypeScript ones and the test failed. Extra draws go to their own generator.

## Thumbnails of point-like sketches: render at thumbnail size

A sketch drawing one-pixel stars at 1280×800 and shrunk to 640×400 averages each star with three black pixels and comes out dim and sparse. Render it at 640×400 directly (`sketch.mjs … 640x400`); shrink only pictures whose detail is bigger than a pixel.

## WebKit's OffscreenCanvas strokes paths slowly

Barnes-Hut drew its tree as one canvas path of rectangles (about 14,000 nodes on a Retina canvas). Headless Chromium ran it at 40 fps; the app's WKWebView worker at 18, against 58 with the tree off. Painting the outlines straight into the sketch's own pixel buffer (two tight loops per square, a max rather than a sum so shared edges do not stack to white) brought it to 59. Check sketches in the app (the tour), not only in Chromium, and prefer writing pixels to stroking thousands of paths.

## Orient a marching polygon by its cut edges, not its crossings

Marching tetrahedra first decided which way each triangle faced from the Newell normal of its interpolated crossings. A crossing next to a grid corner makes the triangle a sliver whose normal is noise, and the gyroid's mesh had 315 open edges where neighbouring triangles disagreed. The cut edges' midpoints form the same loop but never collapse: decide the facing on them, then emit the crossings in that order.

## Node's type stripping rejects parameter properties

`constructor(private make: …)` is TypeScript-only syntax with a runtime effect, and `node --experimental-strip-types` (the experiments' test runner) fails with ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX. Declare the field and assign it in the constructor; likewise avoid enums and namespaces in sketch code the tests import.

## Per-pixel loops in WebKit sketches: draw at CSS resolution

The double-pendulum swarm ran at 60 fps in headless Chromium and 8 fps in the app: on a Retina pane the canvas has four times the pixels, and JavaScriptCore was slower at the per-pixel work (fading trails, tone mapping with three `exp` a pixel, ~200,000 splats a frame). Drawing the light buffers at CSS-pixel resolution into a small `OffscreenCanvas`, scaling it onto the pane with `drawImage`, tone mapping through a table, and drawing text at full resolution afterwards brought it to 64 fps. N-Body's sketches did the same work at full resolution and held 60, so measure in the app (the tour) rather than assume.

## TypeScript: literal-index writes can make a `const` circular

In Lorenz's `lyapunov`, `const dx = s[3]! - s[0]!` inside a loop that later assigns `s[3] = s[0]! + dx * …` fails strict checking with TS7022 ("implicitly has type 'any' because it … is referenced directly or indirectly in its own initializer"): TypeScript narrows element access by literal index, and the assignment feeds back into the narrowing. Annotate the type (`const dx: number = …`).

## Grid neighbours: tell the direction by row, not by index difference

Maze Generation's `Maze.set` first decided "east or south" by whether the two cells' indices differed by one. In a one-column maze the cell below is also index + 1, so south passages were stored as east ones; most generators stayed self-consistent and only recursive division (which writes the south flags directly) failed, in the property test's 1 × 7 case. Compare rows (`y(a) === y(b)`), and keep degenerate grid shapes (one row, one column) in tests.

## A ResizeObserver does not report moves

The output pane reported its rectangle only on size changes, window resizes and display changes, so a pane that moved without resizing (a transform, a sibling changing size, a layout shift) left the native layer behind. Moves are watched with an `IntersectionObserver` shrunk to the pane's rectangle (`app/ui/src/components/watchMoves.ts`). Its first report after (re)arming must count as a possible move: the first version took a share under 1 there for rounding and lost moves that came right after a previous one (6 failures in 30 runs of the end-to-end test).

## Compare a measured layout until it settles

The end-to-end test "reports the pane rectangle in CSS pixels" failed once with x off by 133 px. That is exactly how far the pane moves when the experiment's rail (240 px, beside a code pane and output in a 1 : 1.25 split) arrives with its data: 240 × (1 − 1/2.25) = 133.3. The test measured the pane's box once, before the rail appeared, while the app had reported the settled rectangle. Layout checks should poll until the two agree (`paneMismatch` in `app/ui/e2e/support.ts`), not compare one early measurement.

## A timer restarted every step never runs out

Transmissions' automatic gearboxes call `engine.start()` every step while the engine is stalled, and `start()` set the starter's half-second timer each time, so the starter never finished: its 80 N m kept turning the engine, and through a creeping clutch it drove the car to 58 km/h with the throttle shut. An action that runs for a while must ignore being asked again while it runs (`Engine.start` only arms the timer when it is not already counting).

## Snapping two spinning bodies together must keep their momentum

The clutch solver (`couple` in `experiments/transmissions/shared/powertrain.ts`) treats a coupling that is nearly locked as rigid. It first set the engine's speed to the driven side's, throwing away the last bit of slip; an engagement then lost momentum (0.08 of 72 kg m²/s in the test). Join the bodies at the speed that keeps their momentum, (J_b ω_b + J_a r ω_a) / (J_b + J_a r²), and count the lost kinetic energy as heat; the test now checks the heat against ½ I1 I2 / (I1 + I2) Δω².

## A damper on a contact must not push past friction

`TyreSlip` (the shared tyre's slip lag) adds damping near rest so a parked car does not bounce. A wheel spinning up from rest changes its slip fast, and the damper alone pushed 14 kN through tyres that can grip 9.8: the launch was faster than grip allows. Cap the total force at friction.

## Locking a clutch onto spinning wheels

A scripted launch that lets the clutch up on a timetable locked it while the wheels were spinning (21.7 km/h at the rim, 5.6 on the road); the engine's inertia, now part of the wheels', then carried them past the road speed and the tyres dragged the car back. A launch must watch wheel slip as a driver does (hold the clutch while the wheels slip), and end only when the clutch is locked with the wheels gripping.

## A car balanced neutral at the limit spins when braked into a corner

Vehicle Handling's first reference car had both axles equally close to their grip at the limit; braking into a corner moves load forwards, so the rear lost grip first and the scripted driver spun at the first corner. Road cars are built to understeer with a margin (here 72% of the braking on the front, 10% more grip at the rear), and a speed plan should brake before the corner (a friction ellipse), not in it.

## A spin can pass a yaw-rate test

The sine-with-dwell measure is the yaw rate one second after the steering ends, as a share of its peak. A car that spins all the way round can be turning slowly again by then and read as stable (11% at 12° in Vehicle Handling). Check the largest sideslip too.

## A fast traction control chases the converter round a limit cycle

Drive Layouts' first traction control cut the throttle fast while a wheel spun and gave it back fast once it gripped. Through a torque converter the drive lags the throttle (the engine has to change speed first), so the two swung round each other every 0.6 s and the launch on snow lost 6 to 8% of what the tyres could give. A slow integrator that finds the steady throttle, with a proportional cut only on slip past the peak, keeps 97 to 99% (`Layout.control` in `experiments/drive-layouts/shared/layout.ts`; the test compares each launch with its closed form).

## A tyre driven at its peak slip has no grip left sideways

With the combined-slip tyre the force points along the slip, so a driven wheel held at the slip of peak grip (31% on snow) gives almost no side force for a small slip angle. The rear-driven car fishtailed and spun on a straight under traction control, whatever its target. A scripted driver must squeeze the throttle as the road allows (Drive Layouts' circuit: none past 60% of the grip used for turning, at most 1.2 × μ of it); real cars add stability control.

## Joining two shafts after the brakes have acted undoes the brakes

The on-demand coupling first snapped the front and rear axles to the solver's joined speed after each axle's wheels had been braked; the solver knew nothing of the brakes, so every locked step put back the speed they had taken off, and the car took 45 s to stop. Join before the brakes act, or (as real couplings do under braking) open the clutch.

## A search window must judge a segment by its whole span

`Path.nearest` in the drivetrain experiments' `world.ts` only searched segments that started within 40 m of the last answer. A straight road drawn as one long segment starts far behind the car after 40 m, so the search found nothing better than the road's first point, and pure pursuit steered at a point behind the car: on the Braking split-μ stop the driver held 1.3° of lock while the car spun. Skip a segment only when all of it is out of range (`s[i + 1] < hint − 40` or `s[i] > hint + 40`). Long straights that had passed their tests hid it, because steering at nothing on a straight looks like holding the wheel still.

## A locked wheel does not decelerate

The rule-based ABS first ended a release once the wheel stopped slowing faster than the car. A wheel that has locked has stopped slowing altogether, so it passed, and the brake was held with the wheel locked for the rest of the stop. End a release when the wheel spins back up (its rim accelerating), not when its deceleration eases.

## An ABS speed estimate from the wheels collapses when they all slip

The estimate is the fastest wheel's speed, allowed to fall at some rate between samples. On ice every wheel slips at once and spins back up only partly between releases, so with a fixed 1.3 g fall the estimate dropped to 9 km/h with the car at 90, the ABS switched off and the wheels locked; learning the slope from the wheels' recoveries learnt the same error. Bounding the fall by a longitudinal accelerometer (as cars with stability control carry) fixed it (`experiments/braking/abs/model.ts`).

## An input held still through a Runge-Kutta step lags it by half a step

The quarter car first took the road's height at the end of each 0.5 ms step and held it through all four Runge-Kutta stages. The body's acceleration matched the transfer function to 0.1%, but the tyre's load, kt (zu − zr), is a small difference of two nearly equal heights at low frequency, and the half-step lag in zr put it 2.6% low at 3 Hz. Pass the input at the step's end and interpolate from the last one across the stages (start, middle, middle, end): `QuarterCar.step` in `experiments/suspension/shared/quarter.ts`, and the half and full cars likewise.

## Rotation and spin integrated apart drift; together they do not

`Body.step` in Game Car Physics first advanced the angular velocity by Euler's equations (RK4 in the body's axes) and then turned the orientation by the step's mean angular velocity. A box tumbling near its middle axis (which flips over and back) drifted 2.3% in energy over 10 s at 1 ms. Integrating the orientation and the body-frame spin as one state with RK4 (q̇ = ½ q ω, I ω̇ = τ − ω × I ω) keeps energy and angular momentum to 1e-12 (`experiments/game-car/shared/rigid.ts`).

## A car placed on the ground needs the ground's tilt under all four wheels

Resetting a car with the ground's normal at one point put it on its roof when that point was a kerb's edge (a finite difference across a step is not a normal), and a car placed level on a slope starts with its uphill wheels deep in the ground and is fired off. Take the plane through the four wheels' ground heights (`footprint` in `experiments/game-car/shared/terrain.ts`, the arcade car's tilt likewise).

## XPBD friction on a light wheel jointed to a heavy body

In Game Car Physics' unfinished XPBD car (`experiments/game-car/xpbd-attempt/`), static friction judged against the 40 kg wheel's own push almost never limited, because the joint keeps dragging the wheel with the 1240 kg chassis behind it: the car cornered at 1.9 g on μ = 1 and rolled. Adding the pushes over passes inflates the normal pushes too; spending the friction budget in both the position and the velocity pass doubles it. A budget from the wheels' loads, shared by both passes, gave the right friction limit, but on the circuit the wheels rode millimetres above the falling road (the push out of the ground leaves a separating speed) and lost grip. Its README lists what was tried.

## A scripted driver at the limit hides whether a car model is wrong

The raycast cars left the circuit at its west end when the scripted driver took the bends at 0.7 g and braked late; at 0.55 g, braking 35 m out, every car lapped within 0.9 m of the line. Before blaming a vehicle model, give the script margin and see whether the fault follows the car or the driver.

## A fourth-difference problem needs a coarse solve first

Racing Line's minimum-curvature line minimises the sum of squared second differences of the line, a quadratic whose sweeps (projected Gauss-Seidel) took 100,000 to 300,000 rounds to settle, the long, gentle part of the line moving last. An active set with Cholesky cycled when it freed every pinned offset at once, and took hundreds of rounds freeing one at a time. Solving on every 4th station, and every 4th of those, and interpolating each level up as the next one's start, gives the line to 0.1 mm in a fraction of a second (`experiments/racing-line/shared/curvature.ts`).

## Count a step's dissipated work at the mean of the velocities before and after

In semi-implicit Euler a node's kinetic energy changes by exactly F · ½(v₀ + v₁) dt, so damping, friction and outside forces counted at that mean velocity balance the account; counted at the velocity before the step, a node-beam car's drop onto stiff contacts (ω dt = 0.35) overstated the losses by 23%. `NodeBeam` keeps those forces apart (`resist`, `push`) and counts them in `integrate` (`experiments/soft-body-car/shared/nodebeam.ts`); the same car's account then closes to 8 J in a drop and 2 kJ in a whole run with a crash.

## Static friction must cancel the node's other sideways forces too

Coulomb friction that only stops a node's sliding speed each step lets a light node creep under a steady pull by F dt / m every step (about 1 m/s for a 0.35 kg tread node pulled by 1 kN). Applied after every other force is known, the friction should cancel the sliding speed and the sideways force together, up to μN (`collide` in `experiments/soft-body-car/shared/course.ts`, and Crash's ground likewise).

## Air pressure on nodes must be the gradient of p V

A pressured tyre that spread each tread face's p A over its four corners drove itself along at 190 N while rolling freely: that force field is not a gradient, so it does work round a closed path. Pushing each node by p times the gradient of the enclosed volume (here each side's ring area times half the width: ½ p (w/2) (x_k+1 − x_k−1) × a) is conservative, and the free-rolling force became a 2.4% resistance (`air` in `experiments/soft-body-car/shared/wheel.ts`).

## A brake that stops a wheel each step chatters

The node wheels' brake first applied the torque that would stop the tread in one step. The tread is tied to the ground and its light upright, so the torque overshot and the car chattered on the spot, pumping 293 kJ through a car standing still. A damper on the tread's turning relative to its upright, with c dt (1/I_tread + 1/I_upright) = 1, capped at the brake's torque, holds still and stops from 40 km/h in 6.4 m (`brake` in `experiments/soft-body-car/shared/wheel.ts`).

## A ray that starts inside a solid reads its top as the ground

The soft body on ray wheels was thrown 4.5 m up at the wall: once its front had crumpled into the wall, the front struts' rays started inside it and took the wall's top, 1.3 m above the strut, for the road, and the springs and bump stops fired. A ray must ignore a surface above where it starts (`experiments/soft-body-car/ray-wheels/model.ts`).

## An explicit step that is too long can melt a node-beam car instead of exploding it

At 750 steps a second the soft-body cars did not fly apart: the instability pumped in energy, plastic flow burnt it as fast (megajoules a second), and the car shrank into a vibrating heap that never tripped a check on positions. Watch the energy account: a car that creates more than a set amount has blown up (`SoftCar.step` in `experiments/soft-body-car/shared/car.ts`).

## Do not edit a shell script while it runs

Bash reads a script as it goes, from a byte offset, so an edit above the command it is running shifts what it reads next: it can repeat or cut a command. `scripts/check-cloud.sh` runs for many minutes in the background (the seed shader test alone takes about six on SwiftShader), so finish edits to the check scripts first, or run a copy, and restart the run after any edit.

## toml_edit keeps a comment with the item after it

In `toml_edit`, a comment above a table is that table's decor prefix, and the comments at the top of a file belong to its first table. Deleting the first `[[folders]]` table therefore deleted the file's explaining header too, and in a file holding only comments (every folder deleted) the comments are the document's trailing text, so a newly pushed table printed *above* them. `folders.rs` (`FoldersDocument`) moves whatever is before the first table's last blank line onto the next table when it removes the first, and keeps a comments-only file's text as a header to put back in front. Test edits of hand-written TOML against a file with comments in those places (`edits_keep_hand_written_comments_and_the_id`, `the_header_survives_the_last_folder_going`).

## Bindings of the shell's types are written by hand off the Mac

ts-rs writes a type's TypeScript when its crate's tests run, and `simlab-app` (the shell) only builds on macOS, so in a Linux container its types' bindings (`LibraryOverview`, `OpenResult`, …) cannot be regenerated. Edit the file in `app/ui/src/core/bindings/` by hand in ts-rs's exact shape (imports sorted by type name, doc comments as `/** … */` before each field, `?` for `#[ts(optional)]`); the Mac's `cargo test -p simlab-app` rewrites it, and a diff then shows any slip. Types in `simlab-core` regenerate anywhere with `cargo test -p simlab-core`.

## Test a heading convention at an oblique heading

Game Car Physics measures headings anticlockwise from above with y up (forward (cos ψ, 0, −sin ψ)), which is a right-handed turn about +y, but `headingUp` (`experiments/game-car/shared/math.ts`) turned by −ψ, so a body placed at ψ faced (cos ψ, 0, +sin ψ). Every start on the circuit is along ±x, where the two agree, and the raycast cars read their heading back from the body after placing it, so only the arcade car showed it: it keeps ψ and rebuilds its body from it each step, so steered left it moved left while its body, and the chase camera behind the body, turned right. Every test passed. Check a convention at headings like 0.7, 2.0 and −2.5 rad, and check that the body points the way the car moves (`game-car.test.mjs`, "Headings").

## A raycast vehicle needs its body to meet the ground too

A raycast car's wheels are rays cast down the body's own axis, so they hold it up only while it is the right way up. Rolled past its side, its rays point at the sky, nothing else touches the ground, and it falls through and keeps falling: 11 of 40 random drives round Game Car Physics' banked end did. Games give the chassis a collider; here `experiments/game-car/shared/hull.ts` tests 16 points of the drawn shell against the height field, with contact and friction impulses before the body moves and a push-out after it by moving the body (`Body.shift`), not by a bias velocity, which would throw the car off the ground with energy it never had. It also cut rollovers from 11 to 3 of those 40 drives: the bumper now meets an embankment before the suspension mounts go under the ground, where the rays' extended bump stop pushes with 253 kN.

## The drawn ground must reach as far as the physics ground

Game Car Physics' height function went on for ever, but its drawn grid stopped 21 m beyond the circuit's verges, so a car driven off the circuit carried on over empty sky. The hills now fade to a flat plain over the grid's last 15 m (`DETAIL` in `experiments/game-car/shared/terrain.ts`), and the plain is drawn as four flat rectangles round the grid out to 5 km (`plainMesh` in `shared/sketch.ts`). A test checks the plain is flat beyond the grid and the hills round the circuit are unchanged.

## Taking several numbers from a list at once is slow in a hot loop

`const [a, b, c] = [x[i], x[j], x[k]]` reads well, and V8 does not always compile it away: in loops that run a hundred thousand times a frame it made cloth three times slower (`pull`, `part` and `rest` in `experiments/cloth/shared/fabric.ts`), and splat training a quarter slower. Write such loops with one `const` a line, and keep the short form for everything else. `Math.hypot` is another: replacing it by a square root made the scene in `experiments/gaussian-splatting/shared/scene.ts` 3.5 times faster.

## The sign of i decides whether a layer soaks light up or makes it

With refractive index n + ik, the matrix of a thin layer must have −i sin δ off its diagonal; with +i the same formula is right for n − ik. Mixed up, absorbing layers amplify, and reflectances above 1 (or odd colours) give it away. Clear layers look right either way, so test one that absorbs (`experiments/iridescence/shared/stack.glsl`, `layers/optics.ts`).

## A buffer's name cannot name anything else, not even a member

The shader runtime makes each `[[shader.buffers]]` name a macro. A function argument, a local variable or a struct member of the same name then fails to compile with "Expected RightParen" in the generated declarations (`water` in Paint and Ink's `laid.glsl` and `Stroke.water` both did). `glsl_cpu.py` defines the names so that it refuses them too.

## What makes the dark line round a watercolour wash

Not faster drying at the rim, as one reads: that dried the rim out, the wash shrank, and its edge *faded*. Water runs outwards to dry paper, which it does not cross, and leaves its pigment there; the longer it stays wet, the darker the line (`experiments/paint-and-ink/watercolour/wash.frag`; measured in its README). Vary one thing and measure before believing the explanation.

## Processors crawl on numbers too small for full precision

A simulation that fades towards zero (ink, water) ends in subnormal floats, on which a processor is up to a hundred times slower; graphics cards flush them to zero. Ports of shaders to C or C++ must set the same mode (`_mm_setcsr(_mm_getcsr() | 0x8040)`, in `scripts/headless/glsl_cpu.py`).

## A canvas that is not on the page stops after half a minute

Chrome stops giving frames to an `OffscreenCanvas` whose placeholder is not in the document, so captures of web sketches longer than about 30 seconds silently showed an earlier moment. `scripts/headless/sketch.mjs` now adds the canvas to the page.

## Whole-number parameters take no step

`step` is only for `float` parameters; on an `int` the manifest is refused ("unknown field `step`") and the card shows an error. The library test (`cargo test -p simlab-core --test library`) finds it in a tenth of a second: run it after writing manifests, not at the end.

## Cloth is only as thick as its corners are close

Self-collision between corners holds only if they are pushed apart by more than they are spaced: at 2.1 cm apart, a thickness of 2.4 cm let nothing through, 1.8 cm let 20 edges through and 1.2 cm more than 0.6 cm did, since what has slipped through is then held on the wrong side (`experiments/cloth/self-collision/README.md`). Front and back of a garment must be kept apart while they are sewn, too.

## Small traps in small physics

- Pushing a node out of a body by moving it stores energy in the springs beside it; count it, or remove the matching speed (Destruction's finite elements).
- Muscles without a limit on power let evolved creatures fling themselves; give them a force that falls with speed (Evolving Creatures).
- A wind-tunnel outlet must swallow wakes: thicker air over the last ten cells and no inflow (Wind Tunnel's 3D car).
- Greenshields' straight speed curve makes traffic waves run forwards; real ones run back, which needs flow to fall off early (Phantom Traffic Jams).
- In crowds, starting from a perfect circle deadlocks; a little unevenness is not noise but part of the problem (Passing Without Bumping).
- Animals need a fixed cost of living, or selection shrinks them without end (Evolving World).
- `-ffast-math` removes checks for NaN; keep `-fno-finite-math-only`.
