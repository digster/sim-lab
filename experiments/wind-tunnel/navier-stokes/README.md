# Navier-Stokes Grid

The incompressible Navier-Stokes equations on a 400×160 grid, with
Stam's stable fluids: wakes, vortex streets and stalls.

## The idea

**Stable fluids** (Stam, 1999) splits each time step into parts that are
each easy and stable:

1. **Advection**: the velocity is carried along by itself. Semi-Lagrangian:
   for each cell, trace back along the flow and take the velocity found
   there (interpolated). Stable at any time step.
2. **Projection**: the result has some divergence (flow piling up or
   thinning out), which an incompressible fluid cannot have. Solve
   `∇²p = ∇·v` for a pressure and subtract its gradient: what remains is
   divergence-free (the Helmholtz-Hodge decomposition).

There is no explicit viscosity term: the interpolation in step 1 smooths
the velocity a little every step, and that numerical diffusion acts as the
fluid's viscosity: at the default wind speed, low enough for a clear vortex
street behind the cylinder (it starts shedding within about 25 seconds).

**The tunnel's boundaries**: air enters on the left at the wind speed,
leaves freely on the right (pressure held at 0), slides along the top and
bottom; at walls the velocity is zero and the pressure has no gradient
through them.

## How it works

The passes, each a buffer (see the shader runtime's
[buffers](../../../docs/shader-runtime.md#buffers-shaders-that-keep-state)),
with helpers in [`common.glsl`](common.glsl):

- [`walls.frag`](walls.frag): the walls you paint, at half the pane's
  resolution.
- [`velocity.frag`](velocity.frag): advection and the boundaries.
- [`divergence.frag`](divergence.frag), [`pressure.frag`](pressure.frag)
  (40 Jacobi iterations per step, warm-started), [`project.frag`](project.frag):
  the projection.
- [`smoke.frag`](smoke.frag): a rake of thin smoke streams released at the
  inlet every 12 cells, carried by the flow at twice the grid's resolution.
- [`image.frag`](image.frag): smoke, speed, pressure or vorticity.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Obstacle, Angle of attack | As in the other algorithms (90° turns the plate across the stream) |
| Wind speed | Cells per step: faster is more turbulent (higher effective Reynolds number) |
| Steps per frame | Simulation speed |
| View | Smoke, speed, pressure or vorticity |

## What to look for

- **The vortex street.** With the cylinder, the wake starts symmetric and,
  after some seconds, begins to swing and shed vortices alternately.
- **Stall.** *Airfoil, stalled*: the smoke streams over the wing peel off
  near the front.
- **Draw a wall.** Drag a line across the flow and watch it build a wake.

## Limits

- Numerical diffusion, not a chosen viscosity: the effective Reynolds number
  depends on the grid and the wind speed.
- First-order advection smears thin features; the boundaries are simple.
- Vorticity confinement (which GPU Fluid uses to keep swirls alive) made
  this open tunnel blow up within seconds even when weak, so it is left out.

## References

- Jos Stam, "Stable Fluids", SIGGRAPH (1999).
- Robert Bridson, *Fluid Simulation for Computer Graphics* (2nd ed., 2015).
- Mark Harris, "Fast Fluid Dynamics Simulation on the GPU", *GPU Gems*,
  chapter 38 (2004).
