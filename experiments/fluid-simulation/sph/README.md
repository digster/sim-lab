# SPH Particles

A liquid as a few thousand particles. Each one feels how crowded its
neighbourhood is and pushes neighbours apart when too crowded, pulls them
together when too sparse. Smoothed particle hydrodynamics (SPH), with
Clavet, Beaudoin and Poulin's *double density relaxation*. Drag to stir;
the arrow keys tilt gravity.

## The idea

**SPH** (Gingold and Monaghan; Lucy, 1977) represents a fluid by particles
that carry its mass. Any quantity at a point is a smoothed sum over nearby
particles, weighted by a kernel that falls to zero at a radius `h`. The
density at particle `i` measures how crowded it is; pressure pushes from
crowded to sparse regions.

**Double density relaxation** (Clavet et al. 2005) is a robust,
position-based form of it. For each particle, with `q = r/h` for each
neighbour within `h`:

```
density      ρ  = Σ (1 − q)²         pressure      P  = k (ρ − ρ₀)
near density ρⁿ = Σ (1 − q)³         near pressure Pⁿ = kⁿ ρⁿ
```

and every neighbour is moved apart by `Δt² (P (1 − q) + Pⁿ (1 − q)²)` along
the line between them (half to each). The first term pulls particles
towards the rest density `ρ₀` (pulling when sparse gives surface tension);
the near term only ever pushes, and keeps particles from clumping.
Velocities are then taken from how the positions actually moved, which is
what makes it stable with a large time step.

## How it works

- [`sph.ts`](sph.ts): the `Particles` class. `step` applies gravity and the
  pointer's stirring, viscosity (pairwise impulses between approaching
  neighbours), predicts positions, runs the relaxation, keeps particles in
  the box, and recovers velocities. Neighbours are found through a uniform
  grid of cells of size `h`, filled by a counting sort each step
  (`buildGrid`), so each particle only checks 3×3 cells.
- [`main.ts`](main.ts): the sketch. Units are points (canvas pixels over
  the pixel ratio) and frames; two steps per frame. It draws each particle
  as a faint disc, added together (`lighter`), so the body of the liquid
  glows and fast particles (spray, foam) turn white.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Particles | How many (more is slower) |
| Stiffness | `k`: how hard the liquid resists compression |
| Near stiffness | `kⁿ`: anti-clumping push and surface tension |
| Rest density | `ρ₀`: the crowding the liquid settles at |
| Viscosity | How much neighbours share their motion |
| Gravity | Strength; the arrow keys tilt it (↑ reverses it) |
| Colour | Of the liquid |

## What to look for

- **The dam break**: the starting block collapses, runs across the floor
  and splashes up the far wall.
- **Surface tension**: drops round off; with *Zero gravity blob* the whole
  liquid pulls into one round blob.
- **Syrup**: high viscosity, slow folding flow.
- **Tilting** with the arrow keys sloshes the liquid around.

## Limits

- Slightly compressible: the liquid's volume breathes a little. Stricter
  methods (PCISPH, DFSPH, position-based fluids) enforce density more
  tightly.
- Thousands of particles on the CPU in JavaScript; production SPH runs
  millions on the GPU.

## References

- Simon Clavet, Philippe Beaudoin and Pierre Poulin, "Particle-based
  Viscoelastic Fluid Simulation", *Symposium on Computer Animation* (2005).
- Matthias Müller, David Charypar and Markus Gross, "Particle-Based Fluid
  Simulation for Interactive Applications", SCA (2003).
- Joe J. Monaghan, "Smoothed Particle Hydrodynamics", *Reports on Progress
  in Physics* (2005).
