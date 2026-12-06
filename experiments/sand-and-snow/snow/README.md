# Snow (Material Point Method)

Snow as a continuum that packs, sticks and breaks. Snowballs collide, hit
a wall, or a column collapses, in snow, sand or jelly; simulated in 3D on
the GPU with the Material Point Method, in Rust.

## The idea

Snow is a nightmare for most simulation methods. As a solid it would need a
mesh, but it breaks and merges, which tears meshes apart. As a fluid it
would have no memory of its shape, but a snowball keeps its shape. The
**Material Point Method** (MPM) uses both points of view:

- **Particles** carry the material and everything it remembers: position,
  velocity, how it has been deformed (the deformation gradient `F`), and
  how much it has been permanently squashed.
- A **grid**, rebuilt every step, is where forces act: particles hand their
  mass and momentum to the grid nodes around them, the grid works out new
  velocities (gravity, walls, and, for free, contact between pieces), and
  the particles read their new velocities back.

Because collisions happen on the grid, two snowballs need no collision
detection: their particles simply land on the same nodes. Because each
particle keeps `F`, the material can be elastic, or remember only part of
a deformation (**plasticity**), or forget it entirely.

Stomakhin et al. (2013) gave snow its material law. `F` is split into an
elastic part and a plastic part. Stretch or squeeze the elastic part by
more than a little (θs = 0.75% stretch, θc = 2.5% squeeze) and the excess
becomes plastic: permanent. Snow that has been squeezed permanently is
**harder**: stiffness grows as `exp(ξ (1 − Jp))`, with `Jp` the volume left
after plastic compaction and ξ = 10. Loose snow packs into hard snow; snow
pulled apart barely resists, so it breaks.

## How it works

Each step (`dt` = 10⁻⁴ s, 40 steps a frame) is three compute passes in
[`mpm.wgsl`](src/mpm.wgsl), on a 64³ grid over a box one metre across:

1. **p2g** (particles to grid): each particle adds its mass and momentum to
   the 27 nodes around it, weighted by quadratic B-splines. This is MLS-MPM
   (Hu et al. 2018): the particle's affine velocity field `C` and the force
   from its stress `τ` enter as one matrix, `m C − dt · V · 4/dx² · τ`.
   Thousands of particles add to the same nodes at once, and WGSL has no
   atomic addition for floats, so the grid holds 32-bit integers in fixed
   point (2¹⁶ per particle's mass) added with `atomicAdd`.
2. **grid**: momentum over mass gives velocity; gravity; nothing moves out
   through the box's sides or the wall; the floor stops downward motion and
   slows sliding by Coulomb friction (*Floor friction*).
3. **g2p** (grid to particles): each particle reads its velocity and `C`
   back, moves, updates `F ← (I + dt C) F`, and applies its material:
   - **Snow**: clamp `F`'s singular values to [1 − θc, 1 + θs] (the rest
     becomes plastic and changes `Jp`), then fixed-corotated stress scaled
     by the hardening.
   - **Sand** (Klár et al. 2016): Drucker-Prager plasticity in log strain:
     pulled apart, sand has no strength; sheared beyond its friction angle
     (*Sand friction angle*), the shear is projected back onto the cone.
   - **Jelly**: neo-Hookean, purely elastic.

   The singular values come from a Jacobi eigen-decomposition of `FᵀF`
   (good for the near-identity `F` that snow's and sand's plasticity keep).
   The pass also writes each particle as a sphere for the shared view (the
   GPU never hands the particles back to the CPU), with less skylight where
   the particle is surrounded.

[`mpm.rs`](src/mpm.rs) holds the buffers, the materials and two GPU tests:
colliding snowballs keep their total momentum (without gravity or walls),
and a dropped ball of each material comes to rest on the floor.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Two snowballs collide, throw at a wall, collapse a column |
| Material | Snow, sand or jelly |
| Throwing speed | How fast the balls fly (m/s) |
| Floor friction | Coulomb friction with the floor |
| Sand friction angle | For sand: steeper angles leave a higher heap |
| Steps per frame, Step | Simulated time per frame (steps × step); larger steps can blow up, especially for hard-packed snow |

## What to look for

- **Snowballs.** *Two snowballs collide*: they squash where they meet, stick
  together, and break into lumps as they slide apart. A third of the
  particles end up compacted (measured: 36% with `Jp` < 0.98 after 1.2 s
  simulated); packed snow is drawn a little bluer.
- **A wall.** At 3 m/s a snowball flattens on the wall and drops; *Hard
  throw (6 m/s)* packs its face hard (bluer) and it rebounds. *Jelly at a
  wall* bounces away whole.
- **The same column three ways.** *Collapse a column*: snow stands (it is
  cohesive), so does jelly (it is elastic), and sand slumps into a low heap.
  Compare with Grains' column.
- **Sand cannot be a ball.** *Two snowballs collide* in Sand: the balls
  burst on contact and spray along the floor and up the box's sides.
- **Slow motion.** 40 steps of 10⁻⁴ s are 4 ms of simulated time per frame:
  at 60 frames a second the scene runs at a quarter of real speed.

## Limits

- A 64³ grid: a snowball is about 11 cells across, so fractures are coarse
  and fine powder is out of reach.
- Sand slumps flatter than real sand here: a column 3.5 times as tall as
  its radius leaves a heap 5–8.5 cm high for friction angles of 30–50°
  (measured), against about 10 cm in experiments with that shape (Lube et
  al. 2004). Coarse grids make MPM sand too runny.
- Explicit time steps: stiff, hard-packed snow needs small steps.
- Particles are drawn as spheres, so surfaces look beaded rather than
  smooth.
- Submitting more than about a thousand steps in one command buffer made
  the GPU device invalid in testing; the program submits 40 at a time.

## References

- Alexey Stomakhin, Craig Schroeder, Lawrence Chai, Joseph Teran and
  Andrew Selle, "A Material Point Method for Snow Simulation", SIGGRAPH
  (2013).
- Yuanming Hu et al., "A Moving Least Squares Material Point Method with
  Displacement Discontinuity and Two-Way Rigid Body Coupling", SIGGRAPH
  (2018).
- Gergely Klár et al., "Drucker-Prager Elastoplasticity for Sand
  Animation", SIGGRAPH (2016).
- Chenfanfu Jiang et al., "The Material Point Method for Simulating
  Continuum Materials", SIGGRAPH course (2016).
- Gert Lube, Herbert E. Huppert, R. Stephen J. Sparks and Mark A. Hallworth,
  "Axisymmetric Collapses of Granular Columns", Journal of Fluid Mechanics
  (2004).
