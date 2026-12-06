# Sand and Snow

Heaps of granular matter in 3D, three ways: as a surface that avalanches,
as thousands of grains with friction, and as a continuum that packs,
sticks and breaks.

## The problem

Sand flows like a liquid when you pour it and stands like a solid when you
stop. A heap keeps its slope at the **angle of repose**, about 30–35° for dry
sand, because grains rest on each other with friction; disturb the slope
past a steeper angle and an avalanche runs down it. Snow does the same, and
more: it packs under pressure into something much harder, sticks to itself
and breaks apart when pulled.

Nothing about this is captured by an ordinary fluid or an ordinary solid,
so there are several ways to simulate it, each giving up something:

- Follow only the **surface** of a heap: cheap, and good at slopes and
  avalanches, but no grains and no overhangs.
- Follow every **grain**: the real thing, but a cupful of sand has millions
  of grains, so the grains are huge and few.
- Treat the material as a **continuum** with the right plasticity: no
  individual grains, but snowballs, compaction and fracture come out of
  the material law.

## The algorithms

| Algorithm | What it follows | Runs on | Look for |
|-----------|-----------------|---------|----------|
| [Sandpile](sandpile/README.md) | The height of the sand on a 256×256 grid, and where it is moving | GLSL buffers, drawn as a mesh | Flanks at the angle of repose; avalanches between two critical angles |
| [Grains](grains/README.md) | Up to 20,000 spheres with static and kinetic friction (position-based dynamics) | Rust, CPU | A heap from a spout; a column slumping |
| [Snow (MPM)](snow/README.md) | A continuum carried by particles, on a 64³ grid (MLS-MPM) with snow, sand or jelly plasticity | Rust, GPU compute | Snowballs packing, sticking and breaking |

The two Rust programs share [`shared/view`](shared/view), a small crate that
does everything but the physics: the orbit camera, the shared surface, the
floor, the sun's shadow map, and drawing each grain or particle as a sphere
(a camera-facing square whose fragments trace the exact sphere). Run with
`SIMLAB_FRAMES` set, it writes frames instead, so both can be checked
without the app (`scripts/headless/run_native.py --output frames`).

## What to look for

- **One angle or two.** In Sandpile, *No hysteresis (one angle)* grows
  smoothly; the default (stops at 32°, starts at 35°) grows in avalanches:
  *Show: Moving sand* shows patches of the flank letting go and stopping.
- **The heap's slope** in Grains depends on friction: compare *Friction*
  0.3 and 0.6, and *Frictionless (a puddle)*.
- **Grains versus continuum.** Collapse a column in Grains, then *Sand
  column* in Snow (MPM): the same experiment, solved two ways.
- **What snow does that sand cannot.** In Snow (MPM), *Two snowballs
  collide*: they squash, stick together and break into lumps; packed snow
  turns a little bluer. Switch *Material* to Sand (the balls burst into a
  spray) or Jelly (they bounce).

## Further reading

- Ralph A. Bagnold, *The Physics of Blown Sand and Desert Dunes* (1941).
- Heinrich M. Jaeger, Sidney R. Nagel and Robert P. Behringer, "Granular
  Solids, Liquids, and Gases", Reviews of Modern Physics (1996).
- Miles Macklin, Matthias Müller, Nuttapong Chentanez and Tae-Yong Kim,
  "Unified Particle Physics for Real-Time Applications", SIGGRAPH (2014).
- Alexey Stomakhin et al., "A Material Point Method for Snow Simulation",
  SIGGRAPH (2013).
- Yuanming Hu et al., "A Moving Least Squares Material Point Method with
  Displacement Discontinuity and Two-Way Rigid Body Coupling", SIGGRAPH
  (2018).
- Gergely Klár et al., "Drucker-Prager Elastoplasticity for Sand
  Animation", SIGGRAPH (2016).
