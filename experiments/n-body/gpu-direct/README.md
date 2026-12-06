# GPU Direct Sum (3D)

The direct sum again, every star on every star, but on the GPU and in 3D:
16,384 stars, 134 million pairs a step, in under 4 ms. The two disks are
tilted against their orbit, and their tidal tails curl out of the plane.
Drag to orbit, scroll to zoom.

## The idea

The direct sum is the easiest N-body method to run in parallel: each
star's total pull is independent of every other star's, so a GPU can give
each star its own thread. What limits it is memory: every thread needs
every star's position. The classic answer (Nyland, Harris and Prins, 2007)
is **tiling**:

1. A workgroup of 256 threads (256 stars) loads 256 positions into its
   shared, on-chip memory, one position per thread.
2. It waits (a barrier), and then every thread adds up the pull of all 256
   from that fast memory.
3. Next tile, until all the stars have been seen.

Each position is read from main memory once per workgroup instead of once
per thread: 256 times less traffic. The arithmetic is the same as the
direct sum's: a = Σ m d / (|d|² + ε²)^(3/2), with `inverseSqrt` doing the
expensive part.

Each thread adds up only its own star's pull, so pairs are computed twice
(once from each end) and in 32-bit floats; the pairs no longer cancel
exactly, and momentum drifts a little (see below). In return, no thread
ever writes to another's star, and no atomics are needed.

**3D galaxies.** The same recipe as the 2D algorithms (the same random
numbers; with the disks flat and untilted, the stars match the TypeScript
ones to rounding error), then each disk is given a little thickness (0.02)
and tilted about the line joining the galaxies. The orbit lies in the
horizontal plane.

## How it works

- [`src/nbody.wgsl`](src/nbody.wgsl): two compute passes per leapfrog
  step. `kick_drift` (half a kick with the last acceleration, then the
  drift) and `accelerate_kick` (the tiled sum, then the other half kick).
  The second also adds up each star's potential, for the energy.
- [`src/gravity.rs`](src/gravity.rs): the buffers and pipelines; a frame's
  steps go into one compute pass; `read` copies the stars back for the
  energy check, reported every 600 steps on the console.
- [`src/galaxies.rs`](src/galaxies.rs): the galaxies (`colliding_galaxies`,
  `inward_pull`), and a 64-bit direct sum for the tests.
- [`src/render.rs`](src/render.rs) and [`src/view.wgsl`](src/view.wgsl):
  each star a small Gaussian splat, read straight from the simulation's
  buffer as instance data, added up as light into a half-float image, then
  tone mapped with 1 − e^(−light) like the 2D views.
- Tests (`cargo test --release` in this folder, on the GPU): forces and
  potentials against the 64-bit direct sum, and momentum and energy over a
  collision.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Stars | 1024 to 65,536 |
| First and second disk's tilt | Degrees about the line joining the galaxies: 0 turns with the orbit, 90 stands on edge, 180 turns against it |
| Closest approach, Disk's share, Softening | As in the direct sum |
| Steps per frame | Time step 0.01 |
| Brightness | Light per star |

## What to look for

- **Speed.** Measured on this Mac's GPU: 3.8 ms a step at 16,384 stars
  (about 70 billion star-on-star pulls a second), about 36 ms at 65,536. Four times the
  stars, ten times the time: the N² cost, plus fixed overhead at the small
  end. The TypeScript direct sum takes 3.0 ms for 2000 stars.
- **32-bit floats are enough here.** Against the 64-bit sum, the worst
  force error is 5 × 10⁻⁶. Over the collision (4096 stars) the energy
  error stays within about 0.007%, as with the 64-bit direct sum;
  momentum drifts by 1.7 × 10⁻⁵ of Σ m|v|.
- **Tails out of the plane.** With tilted disks, each tail leaves in its
  own disk's plane: orbit the camera to see them cross. *Edge-on intruder*
  stands the second disk on edge; *Flat, as in 2D* puts both in the orbit
  plane, as in the other algorithms.

## Limits

- Still N²: 65,536 stars at two steps a frame run at about 14 frames a
  second (the preset takes one step a frame). Beyond that,
  tree codes and mesh codes on the GPU take over.
- Every pair is computed twice; a CPU code applying each pair to both
  stars does half the work (but cannot use thousands of threads as
  easily).
- 32-bit positions lose precision far from the origin; fine for two
  galaxies, not for a cosmological box.

## References

- Lars Nyland, Mark Harris and Jan Prins, "Fast N-Body Simulation with
  CUDA", *GPU Gems 3*, chapter 31 (2007).
- Alar Toomre and Juri Toomre, "Galactic Bridges and Tails", The
  Astrophysical Journal 178 (1972): inclined disks and the tails they
  throw.
- John Dubinski, Christopher Mihos and Lars Hernquist, "Using Tidal Tails
  to Probe Dark Matter Halos", The Astrophysical Journal 462 (1996).
- The WebGPU Shading Language specification, "Workgroup memory" and
  `workgroupBarrier`.
