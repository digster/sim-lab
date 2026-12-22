# Water Rendering

Ways to simulate and shade a water surface, from layered sine waves to a
sea you can dive into and surf breaking on a beach.

## The problem

Water is hard to fake because two separate problems meet at its surface:

- **Motion.** Ocean waves are many overlapping waves of different lengths,
  directions and speeds. Longer waves travel faster (deep-water dispersion,
  `ω = √(g·k)`), and steep waves have sharp crests and broad troughs, not the
  rounded shape of a sine.
- **Light.** What you see is partly the sky reflected off the surface and
  partly light coming up from below, and the balance depends on the angle you
  look at it from (the Fresnel effect): at grazing angles water is a mirror,
  looking straight down you see into it. Under the surface, light is absorbed
  (red first, which is why deep water is blue-green), scattered, and bent
  (refraction).

Each algorithm here picks a different way to make the surface move, and a
different amount of the lighting to model.

## The algorithms

| Algorithm | Runtime | How the surface moves | Lighting | Good at | Weak at |
|-----------|---------|-----------------------|----------|---------|---------|
| [Sum of Sines](sum-of-sines/README.md) | WGSL shader | A height field of directional sine waves, ray-marched per pixel | Fresnel sky reflection, scattering tint, haze | The simplest model; smooth, rounded swell | Crests are never sharp; ray-marching gets expensive |
| [Gerstner Waves](gerstner-waves/README.md) | GLSL shader (mesh) | Trochoidal waves move grid points in circles | Fresnel, sun glint, light through crests, crest foam | Sharp crests, the standard in games | Too steep a sum makes the surface loop over itself |
| [Game-Style Water](game-style-water/README.md) | Rust program | Gerstner waves, calmer in the shallows | Refraction of the scene below, depth absorption, shore foam | Water as part of a scene, like a game engine draws it | Waves are still a hand-tuned sum, not a spectrum |
| [FFT Ocean](fft-ocean/README.md) | Python program | A wind-driven wave spectrum evolved in frequency space, inverse FFTs per frame | Top-down shading, Jacobian foam | Statistically realistic open sea, thousands of waves at once | Seen only from above here; heavy on the CPU |
| [Height-Field Ripples](height-field-ripples/README.md) | JavaScript sketch | The wave equation on a grid: disturbances spread and reflect | Refracted pool floor, caustics from curvature | Interactive ripples you can stir | A pool, not an ocean; ripples are slightly squarish |
| [GPU Ocean](gpu-ocean/README.md) | TypeScript sketch (WebGL2) | Two tiles of the wind's spectrum, transformed on the GPU every frame | Fresnel, glitter, light through crests, whitecaps, Snell's window and light shafts under water | A whole sea to orbit and dive into, with things afloat | One sheet of water: no curling breaker |
| [Breaking Waves](breaking-waves/README.md) | TypeScript sketch (WebGL2) | The shallow-water equations over a real bed | Clear shallows, white water, wet sand, spray | Swell that shoals, turns, breaks and runs up a beach | Shallow water only; no tube |

## What to look for

- **Crest shape.** Compare Sum of Sines with Gerstner Waves side by side
  (**Compare with…**): the same idea of summed waves, but Gerstner's points
  move in circles, so crests pinch and troughs flatten. Raise Gerstner's
  steepness towards 1 and the crests start to fold over.
- **Fresnel.** Orbit the camera down towards the horizon in any 3D one: the
  water turns from its own deep colour into a mirror of the sky.
- **Depth.** In Game-Style Water, look at the shore: the water is clear where
  it is shallow, blue-green further out, and foams where it gets thin.
- **Statistics vs. hand tuning.** FFT Ocean's sea comes from a spectrum and a
  wind speed, not from a handful of chosen waves; change the wind and the whole
  sea state changes consistently.
- **Simulation vs. formula.** Every other algorithm evaluates a formula of
  time; Height-Field Ripples steps a simulation, so it reacts to what you do
  (click and drag) and its waves reflect off the edges. Breaking Waves is a
  simulation too, and is the only one whose waves feel the bottom.
- **The same sum, twice.** FFT Ocean and GPU Ocean both add up a wind's
  spectrum by Fourier transform. The Python one fills its frame time with one
  tile seen from above; the graphics card does two tiles, their slopes and
  their foam, and has most of its time left to draw them.

## Further reading

- Mark Finch, "Effective Water Simulation from Physical Models", *GPU Gems*,
  chapter 1 (2004): sum of sines and Gerstner waves for real-time rendering.
- Jerry Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes (2001):
  the FFT ocean.
- Christophe Schlick, "An Inexpensive BRDF Model for Physically-based
  Rendering" (1994): the Fresnel approximation every algorithm here uses.
