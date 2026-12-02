# Lattice Boltzmann

Instead of solving for velocity and pressure, track how many fictitious
particles move in each of nine directions at every node of a grid, let them
hop to the next node, and let them collide. Their averages behave like a
real fluid: flow past a cylinder sheds a Kármán vortex street. Drag to draw
walls.

## The idea

At each node, `f_i` is the amount of fluid moving with velocity `c_i`, for
nine directions: at rest, the four axes, the four diagonals (the **D2Q9**
lattice). Density and velocity are moments:

```
ρ = Σ f_i,    ρu = Σ f_i c_i
```

Each step:

1. **Streaming**: every `f_i` moves one node along `c_i`.
2. **Collision** (BGK, Bhatnagar-Gross-Krook): at each node, the populations
   relax towards the equilibrium distribution for that node's `ρ` and `u`,

   ```
   f_i ← f_i + (f_i^eq − f_i) / τ
   f_i^eq = w_i ρ (1 + 3 c_i·u + 9/2 (c_i·u)² − 3/2 u²)
   ```

   (a low-velocity expansion of the Maxwell-Boltzmann distribution).

A Chapman-Enskog expansion shows that the moments then obey the
Navier-Stokes equations, with viscosity `ν = (τ − ½) / 3`. Walls are
**bounce-back**: populations that stream into a wall node are sent back the
way they came, which gives no-slip walls of any shape for free. Everything
is local, which suits parallel hardware.

The **Reynolds number** `Re = U·D / ν` (inflow speed × cylinder diameter /
viscosity) decides the flow's character: below about 47 the wake behind a
cylinder is steady; above it the wake starts to shed alternating vortices.

## How it works

Everything is in [`main.py`](main.py), with NumPy, on a 400 × 160 lattice:

- `Flow.step`: streaming with `np.roll`, bounce-back on solid nodes,
  outflow (copy the last column), moments, inflow (fixed speed on the
  left), collision. `τ` comes from the Reynolds number.
- The flow starts with a small sideways ripple: a perfectly symmetric start
  keeps a symmetric wake for thousands of steps even where it is unstable.
- `Flow.colour`: vorticity (blue clockwise, red counter-clockwise), speed,
  or smoke injected at the inlet in thin bands and carried along
  (`advect`, semi-Lagrangian), which draws streaklines.
- Dragging marks nodes as walls (`flow.solid`), immediately part of the
  bounce-back.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Reynolds number | 20 to 250: steady, shedding, increasingly irregular |
| Obstacle | Cylinder, flat plate, two cylinders, or none (draw your own) |
| Show | Vorticity, speed, or smoke streaks |
| Steps per frame | Simulation speed |

## What to look for

- **The vortex street**: after a few thousand steps, vortices peel off
  alternately above and below the cylinder and travel downstream.
- **Reynolds number**: the *Laminar (Re 30)* preset settles into two still
  eddies behind the cylinder; 150 sheds.
- **Smoke streaks** around the flat plate: the flow separates at its
  edges and rolls up behind it.
- **Draw** an obstacle in the wake, or a wall across the channel: the flow
  finds its way around.

## Limits

- Low Mach number only: the inflow speed (0.1 lattice units) must stay well
  below the lattice's speed of sound (1/√3).
- BGK goes unstable as `τ` approaches ½ (high Reynolds numbers on a coarse
  grid); the program restarts if it does. Multiple-relaxation-time or
  entropic collision operators are more robust.
- About 140 steps a second on one CPU core (measured in a test container);
  the method shines on GPUs.

## References

- Timm Krüger et al., *The Lattice Boltzmann Method: Principles and
  Practice*, Springer (2017).
- Shiyi Chen and Gary D. Doolen, "Lattice Boltzmann Method for Fluid
  Flows", *Annual Review of Fluid Mechanics* (1998).
- Daniel V. Schroeder, [*Lattice-Boltzmann Fluid Dynamics*](https://physics.weber.edu/schroeder/fluids/) (interactive notes).
