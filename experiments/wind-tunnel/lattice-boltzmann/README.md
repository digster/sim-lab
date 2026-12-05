# Lattice Boltzmann

Air as a lattice gas on the GPU: populations of particles streaming and
colliding on a grid, whose averages obey the Navier-Stokes equations.

## The idea

Instead of solving for velocity and pressure, the **Lattice Boltzmann
method** tracks populations: at every node, `f_i` is the amount of fluid
moving along one of nine lattice directions `c_i` (rest, four axes, four
diagonals: **D2Q9**). Each step has two parts:

- **Streaming**: every population moves one node along its direction.
- **Collision** (BGK): at each node, the populations relax towards the
  equilibrium for the node's density `ρ = Σ f_i` and velocity
  `ρu = Σ f_i c_i`:
  `f_i ← f_i + (f_i^eq − f_i) / τ`, with
  `f_i^eq = w_i ρ (1 + 3 c_i·u + 4.5 (c_i·u)² − 1.5 u²)`.

Averaged over the lattice, this gives the Navier-Stokes equations at low
Mach number, with viscosity `ν = (τ − ½)/3`. Walls are simple: a population
that would stream into a wall **bounces back** the way it came (no-slip).
The Reynolds number is chosen directly: `τ = 3 U D / Re + ½` (for a
32-cell cylinder at an inflow speed of 0.1 lattice units).

Each node needs only its neighbours, which suits a GPU: this is the same
method as the Python Lattice Boltzmann in [Fluid
Simulation](../../fluid-simulation/lattice-boltzmann/README.md), run in
fragment shaders.

## How it works

Nine populations do not fit in one texture, so they live in three buffers:
`f0` (populations 0–3), `f1` (4–7) and `f2` (8, plus density and velocity
for drawing). A buffer pass sees the latest contents of buffers listed
before it, so three copy passes (`c0`, `c1`, `c2`) take the previous step's
populations first, and each update pass reads only the copies
([`common.glsl`](common.glsl), `stepNode`: pull streaming with bounce-back,
inlet set to equilibrium, outlet copying its neighbour, top and bottom
wrapping round, then collision). Each update pass computes the whole node
and keeps its share. Smoke and painted walls as in
[Navier-Stokes Grid](../navier-stokes/README.md).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Obstacle, Angle of attack | As in the other algorithms |
| Reynolds number | 10 to 400: from creeping flow to a lively vortex street |
| Steps per frame | Simulation speed |
| View | Smoke, speed, pressure (`p = ρ/3`) or vorticity |

## What to look for

- **The transition.** *Steady eddies (Re 30)*: two eddies stand behind the
  cylinder and stay. *Vortex street (Re 150)*: they break away in turn
  (from Re ≈ 47 in experiments).
- **Pressure is density.** *View: Pressure* shows the density: a lattice
  gas is slightly compressible, and its pressure is `ρ/3`.
- **The plate across the flow** sheds bigger, slower vortices than the
  cylinder.

## Limits

- Low Mach number only: the inflow speed is kept at 0.1 lattice units.
- Bounce-back walls are staircased on the grid.
- At very high Reynolds numbers (τ near ½) BGK becomes unstable.

## References

- Timm Krüger et al., *The Lattice Boltzmann Method: Principles and
  Practice* (2017).
- Shiyi Chen and Gary D. Doolen, "Lattice Boltzmann Method for Fluid
  Flows", Annual Review of Fluid Mechanics (1998).
