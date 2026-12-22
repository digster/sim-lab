# N-Body Gravity

Two disk galaxies fall towards each other, pass close, and throw out long
tidal tails and a bridge of stars between them, the way Alar and Juri
Toomre first showed in 1972. Four ways to add up the gravity: every star
on every star (direct sum), a tree that lumps distant stars together
(Barnes-Hut), a grid and two Fourier transforms (particle-mesh), and the
direct sum again in 3D on the GPU. Drag to pan (or orbit, in 3D), scroll
to zoom.

And three more, where there are few bodies and other questions: how errors of
stepping pile up, how to follow planets for a hundred thousand years, and what
a black hole does to a star.

## The problem

Every star pulls on every other, so N stars make N(N − 1)/2 pairs: 2
million pairs for 2000 stars, 134 million for 16,000. Each step of the
simulation needs every star's total pull, and a collision takes over a
thousand steps. The algorithms here are the three classic answers to that
cost:

- **Do all the pairs, faster**: the direct sum, then on a GPU, which does
  thousands of pairs at once.
- **Approximate far-away stars by their clumps** (a tree code): a distant
  galaxy pulls on a star almost as a single body at its centre of mass.
- **Never look at pairs at all** (a mesh code): put the mass on a grid,
  solve for the gravitational potential with Fourier transforms, and read
  each star's pull off the grid.

Three choices matter whatever the algorithm:

- **Softening.** A "star" here stands for millions of real ones, and two of
  them passing within a hair's breadth must not fling each other off at
  absurd speeds. The force is softened to G m r / (r² + ε²)^(3/2), which is
  what a small fuzzy cloud would pull with.
- **Time stepping.** Every algorithm uses leapfrog (half a kick, a drift,
  half a kick). It is symplectic: its energy error stays bounded over any
  number of orbits instead of drifting, as it would with plain Euler steps.
- **A start in balance.** Each galaxy is a central mass (its bulge and dark
  halo) and a cold disk of stars on circular orbits. The orbital speed has
  to match the galaxy's actual pull: a flat disk pulls up to 7% harder at
  its edge than a ball of the same mass, and starting stars at the ball's
  speed sets every star at a given radius oscillating in step, which shows
  as rings. So the pull is measured first, averaged around 48 circles
  ([`shared/nbody.ts`](shared/nbody.ts), `inwardPull`).

## The algorithms

All four start from the same stars: the recipe is in
[`shared/nbody.ts`](shared/nbody.ts), and the Python and Rust programs draw
the same random numbers in the same order (their tests check that the
stars match the TypeScript ones to rounding error). The two TypeScript
sketches share the stepping and drawing ([`shared/sketch.ts`](shared/sketch.ts));
each supplies only its accelerations.

Measured on the Mac this was written on, over the collision (t = 0 to 12,
time step 0.01, softening 0.1); the tests in [`tests/`](tests),
`particle-mesh/test_particle_mesh.py` and `gpu-direct` (`cargo test
--release`) print these numbers:

| Algorithm | Default stars | Time per step | Force error | Energy error over the collision | Momentum change |
|-----------|---------------|---------------|-------------|---------------------------------|-----------------|
| [Direct Sum](direct-sum/README.md) (TypeScript) | 2000 | 3.0 ms | none (the reference) | 0.007% | rounding error (10⁻¹⁵) |
| [Barnes-Hut](barnes-hut/README.md) (TypeScript) | 5000 | 7.2 ms (θ = 0.5) | 0.2% on average, 3.9% at worst | 0.39% (θ = 0.5), 2.0% (θ = 1) | 1.5 × 10⁻³ of Σ m\|v\| |
| [Particle-Mesh](particle-mesh/README.md) (Python) | 50,000 | 3.6 ms (256² mesh) | median 1.4% (0.4% on a 512² mesh) | 1.45% (2000 stars) | 6.6 × 10⁻⁷ of Σ m\|v\| |
| [GPU Direct Sum](gpu-direct/README.md) (Rust, 3D) | 16,384 | 3.8 ms | 5 × 10⁻⁶ (32-bit floats) | 0.007% (4096 stars) | 1.7 × 10⁻⁵ of Σ m\|v\| |

The time per step for the TypeScript algorithms is in Node; in the app
they run in a web worker at about the same speed.

### Few bodies, long times

With few bodies adding up gravity costs nothing. What counts is **time**: a
small error in every step, taken a million times.

| Algorithm | Question | Answer |
|-----------|----------|--------|
| [Integrators](integrators/README.md) | Six ways of taking a step, at equal cost. Which goes wrong, and how? | Leapfrog's energy is off by 0.07% after one time round and after a thousand. Runge-Kutta's begins at 0.09% and grows without end |
| [Planetary System](planets/README.md) | Can one take steps as long as a tenth of a planet's year? | Yes: move along the ellipse exactly, and step only the small pushes. Energy off by 1.5 × 10⁻⁷ in a thousand years |
| [Torn by a Black Hole](tidal/README.md) | What if the body is not a point? | It is pulled apart from a depth of 0.9 on, and half of it comes back |

## What to look for

- **Tails and bridges.** Just after the closest approach, each disk's far
  side is flung out into a long curved tail and its near side reaches
  towards the other galaxy. Choose *One retrograde* (or a tilt of 180° in
  3D): the disk turning against the orbit stays round and grows no tail.
  Measured with the particle-mesh at t = 12: both prograde disks have 26%
  of their stars more than 1.5 from their own centre; the retrograde one,
  3.6%. Stars that orbit in step with the passing galaxy feel its pull for
  longest; that resonance is what makes tails.
- **The cost of N².** Double the direct sum's stars and each step takes four
  times as long; Barnes-Hut's tree grows only as N log N (at 10,000 stars
  it is five times faster than the direct sum), and the mesh's cost is a
  fixed part for the grid plus a part in proportion to the stars (3.6 ms a
  step at 50,000 stars, 10.1 ms at 200,000).
- **What approximations cost.** The direct sum keeps energy to about
  0.007%; Barnes-Hut and the mesh do not (their forces are not the exact
  gradient of one potential: the tree changes every step, and the mesh's
  force depends on where a star sits in its cell). Only the TypeScript direct
  sum keeps momentum to rounding error, because it applies each pair's
  force to both stars at once; the GPU adds up each star's pull on its own
  (in parallel, in 32-bit floats), so the pairs no longer cancel exactly.
- **Heavy, unstable disks** (the preset). With 60% of each galaxy's mass
  in a cold disk and little softening (0.03), the disks clump and heat up
  before the galaxies even meet. Measured, one galaxy of 1000 stars alone
  for 6 time units: its stars' random radial motion grows from 0.004 of
  the orbital speed to 0.95, and 19% of them are flung out; with the
  default 30% disk and ε = 0.1, to 0.10 and 0.6%. Real disks are
  stabilised by their dark haloes and their stars' random motions.
- **The mesh is the softening.** In particle-mesh, *Coarse mesh (64)* with
  the mass shown: each square is a cell, and nothing smaller exists for
  the force. The disks' inner parts, a cell or two across, lose their
  balance, and within two time units the disks break into rings and
  filaments.

- **Tides, great and small.** What draws tails out of galaxies and what
  tears the star is the same thing: a pull that is stronger on the near side.

The property tests are in [`tests/`](tests): `nbody.test.mjs` for the
galaxies, `orbits.test.mjs` for the last three.

## Further reading

- Alar Toomre and Juri Toomre, "Galactic Bridges and Tails", The
  Astrophysical Journal 178 (1972).
- Josh Barnes and Piet Hut, "A hierarchical O(N log N) force-calculation
  algorithm", Nature 324 (1986).
- Roger Hockney and James Eastwood, *Computer Simulation Using Particles*
  (1981; Taylor & Francis edition 1988).
- Lars Nyland, Mark Harris and Jan Prins, "Fast N-Body Simulation with
  CUDA", *GPU Gems 3*, chapter 31 (2007).
- James Binney and Scott Tremaine, *Galactic Dynamics*, second edition
  (2008): disks, Toomre's stability criterion, and N-body methods.
- Walter Dehnen and Justin Read, "N-body simulations of gravitational
  dynamics", The European Physical Journal Plus 126 (2011): a review of
  softening, time stepping and force algorithms.
