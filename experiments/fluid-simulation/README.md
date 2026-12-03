# Fluid Simulation

Smoke, water, air past a wing: fluids are everywhere in films, games and
engineering, and there are several fundamentally different ways to
simulate them. Four of them here, each stirred with the pointer.

## The problem

A fluid's motion is governed by the **Navier-Stokes equations**: for the
velocity `u` and pressure `p` of an incompressible fluid,

```
∂u/∂t + (u·∇)u = −∇p/ρ + ν∇²u + f        (momentum)
∇·u = 0                                 (incompressibility)
```

The left side is how velocity changes as the fluid carries it along
(advection); the right side is pressure pushing, viscosity smoothing, and
outside forces. Pressure is whatever keeps the flow from compressing.

Simulations differ in **what they track**:

- **Eulerian** (grid) methods store velocity at fixed points in space and
  move quantities *through* the grid (Stable Fluids, GPU Fluid).
- **Lagrangian** (particle) methods move the fluid itself as particles and
  compute forces from neighbours (SPH).
- **Mesoscopic** methods track populations of fictitious particles on a
  lattice whose averages obey Navier-Stokes (Lattice Boltzmann).

## The algorithms

| Algorithm | Runtime | Kind | Good at | Weak at |
|-----------|---------|------|---------|---------|
| [Stable Fluids](stable-fluids/README.md) | JavaScript sketch (CPU) | Eulerian grid, semi-Lagrangian | Never blows up; simple; the basis of most game smoke | Numerical damping smears small swirls |
| [GPU Fluid](gpu-fluid/README.md) | GLSL stateful shader, 6 passes | The same, on the GPU, with vorticity confinement | Full-resolution smoke at 60 fps | Still damped; Jacobi converges slowly |
| [Lattice Boltzmann](lattice-boltzmann/README.md) | Python program | Mesoscopic, D2Q9 BGK | Flow past obstacles; local, parallel | Low Mach number only; unstable at high Reynolds numbers with BGK |
| [SPH Particles](sph/README.md) | TypeScript sketch | Lagrangian particles, double density relaxation | Free surfaces, splashes | Slightly compressible; many neighbours per particle |

## What to look for

- **Damping.** Stable Fluids and GPU Fluid are both stable because they
  smooth: compare their small-scale detail, and GPU Fluid's *Calm* preset
  (no vorticity confinement) with its default.
- **Incompressibility.** In GPU Fluid set *View* to *Divergence (after
  projection)*: almost black, which is what the pressure solve is for. In
  Stable Fluids, *Few iterations* leaves divergence behind, and the dye
  bunches up and thins out as if the fluid were compressible.
- **Vortex shedding.** Lattice Boltzmann at Reynolds number 30 has a steady
  wake; at 150 it sheds a Kármán vortex street; the same physics as wind
  making a flagpole sing.
- **Free surface.** SPH has one; the grid methods here fill the whole box.

## Further reading

- Jos Stam, "Stable Fluids", SIGGRAPH (1999), and "Real-Time Fluid
  Dynamics for Games", GDC (2003).
- Mark J. Harris, ["Fast Fluid Dynamics Simulation on the GPU"](https://developer.nvidia.com/gpugems/gpugems/part-vi-beyond-triangles/chapter-38-fast-fluid-dynamics-simulation-gpu), *GPU Gems*, chapter 38 (2004).
- Robert Bridson, *Fluid Simulation for Computer Graphics* (2nd ed., 2015).
- Timm Krüger et al., *The Lattice Boltzmann Method: Principles and
  Practice* (2017).
