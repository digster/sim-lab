# Particle-Mesh (FFT)

No pairs at all: the stars' mass is spread onto a grid, the potential
comes from two Fourier transforms, and each star reads its pull back off
the grid. Fifty thousand stars at interactive speed in NumPy; but nothing
finer than a grid cell exists for the force.

## The idea

Gravity's potential is the mass density convolved with the potential of a
single unit mass, its **Green's function**:

    φ(x) = ∫ ρ(x′) G(x − x′) dx′,    G(r) = −1 / √(r² + ε²)

(G = 1, softened like the other algorithms' forces). A convolution is a
product in Fourier space, and the fast Fourier transform does that in
M log M work for M grid points, however many stars there are. Each step:

1. **Deposit** (cloud in cell): each star's mass goes to the four grid
   nodes around it, each node's share bigger the closer the star is to it
   (bilinear weights).
2. **Potential**: FFT the mass grid, multiply by the FFT of G, transform
   back.
3. **Force**: minus the gradient of φ, by central differences between
   neighbouring nodes.
4. **Interpolate**: each star reads the force from the same four nodes,
   with the same weights. Using the same weights both ways makes the pull
   of star A on star B equal and opposite to B's on A, so momentum is kept,
   and a star does not pull on itself.
5. **Move**: leapfrog, as in the other algorithms.

**Isolated, not periodic.** The FFT treats the grid as wrapping around: a
galaxy near one edge would also feel copies of the other galaxy across the
edge. Doubling the grid and filling the new part with zeros (Hockney and
Eastwood) makes every separation that occurs fit without wrapping. Many
textbooks instead solve Poisson's equation, φₖ = −4πG ρₖ / k², which is
right for a periodic box (as in cosmology) but not for two galaxies in
empty space.

**A sheet, not a plane.** The stars lie in a plane but gravity is the 3D
law (pull falling as 1/r²), as in the TypeScript algorithms; so G is the 3D
Green's function sampled in the plane. A 2D Poisson solver would give a
pull falling as 1/r instead.

## How it works

[`main.py`](main.py):

- `colliding_galaxies`: the recipe of `../shared/nbody.ts`, with a port of
  its random number generator (`mulberry32`), so the same star count starts
  from the same stars (`test_the_same_stars_as_the_typescript_galaxies`).
- `Mesh`: the grid over a 16 × 16 box and the Green's function's FFT,
  computed once on the doubled grid. `weights` (cloud in cell), `deposit`
  (`np.bincount` with weights, four times), `potential` (the padded
  convolution), `accelerate` (gradient and interpolation; stars beyond the
  box feel the grid's total mass as one point).
- `Picture`: stars added up as light with `np.bincount`, tone mapped; the
  mesh's mass (log scale) or potential (with contour bands) underneath,
  sampled nearest, so each cell shows as a square.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Stars | 2000 to 200,000 |
| Mesh cells per side | 64 to 512 over a 16-unit box (cells 0.25 to 0.03 across) |
| Show | The stars alone, over the mesh's mass, or over the potential |
| Closest approach, Spins, Disk's share, Softening, Steps per frame | As in the direct sum |

## What to look for

- **Cheap per star.** Measured: 3.6 ms a step at 50,000 stars on a 256²
  mesh, 10.1 ms at 200,000; the mesh itself costs 2.2 ms at 64², 9.0 ms at
  512² (with 50,000 stars).
- **The mesh is the softening.** Against the direct sum (2000 stars,
  ε = 0.1), the force error is 1.4% for the median star on a 256² mesh
  (0.4% on 512²), but 51% for the worst 1% of stars (21% on 512²): those
  within a cell or two of a central mass, whose pull the grid smooths away.
  A few rings remain in the disks' centres for that reason (the stars there
  start at speeds balanced against the exact pull, not the mesh's).
- **Coarse mesh (64)** shows the mass on the grid: 0.25-wide cells, about
  a disk's scale length. Within two time units the disks break into rings
  and filaments.
- **Potential wells** shows φ with a band every 0.1: two wells that merge
  into one as the galaxies pass.
- **Energy is not kept as well.** Over the collision (2000 stars, 256²
  mesh) the energy error reaches 1.45% (the direct sum: 0.007%): the
  mesh's force depends a little on where each star sits inside its cell,
  so it is not the exact gradient of one potential. Momentum changes by
  6.6 × 10⁻⁷ of Σ m|v| (not quite zero: the gradient is one-sided at the
  mesh's edge, and stars off the mesh feel only its total mass).

## Limits

- Resolution is fixed by the grid: dense cores need finer cells than empty
  space. Real codes combine methods: particle-particle/particle-mesh (P³M)
  adds the direct sum for near neighbours; TreePM uses a tree for short
  range and the mesh for long range; adaptive meshes refine where the mass
  is.
- The box: stars flung beyond it only feel the mesh's total mass, and add
  nothing to the grid.

## References

- Roger Hockney and James Eastwood, *Computer Simulation Using Particles*
  (1981; Taylor & Francis edition 1988): cloud in cell, the zero-padded
  Green's function, P³M.
- James W. Eastwood and David R. K. Brownrigg, "Remarks on the solution of
  Poisson's equation for isolated systems", Journal of Computational
  Physics 32 (1979).
- Volker Springel, "The cosmological simulation code GADGET-2", Monthly
  Notices of the Royal Astronomical Society 364 (2005): TreePM.
- James Binney and Scott Tremaine, *Galactic Dynamics*, second edition
  (2008), section 2.9: potentials by Fourier methods.
