# Stable Fluids

Jos Stam's method (1999), the basis of the smoke and fire in many games:
velocity and dye on a grid, moved by tracing backwards along the flow, made
incompressible by solving for pressure. Its point is in its name: it never
blows up, whatever the time step. Drag to stir.

## The idea

Each step splits the Navier-Stokes equations into simpler pieces, applied
one after the other:

1. **Diffuse** (viscosity): solve `(I − ν Δt ∇²) u = u_old` *implicitly*
   with Gauss-Seidel iterations. An explicit step would blow up for large
   `ν Δt`; the implicit one only smooths.
2. **Project**: make the velocity divergence-free. Any field splits into a
   divergence-free part and a gradient (Helmholtz-Hodge); solving the
   Poisson equation `∇²p = ∇·u` for a pressure `p` and subtracting `∇p`
   leaves the incompressible part.
3. **Advect** velocity by itself, **semi-Lagrangian**: for each cell, trace
   back along the velocity for one time step and take the (interpolated)
   value found there. It only ever interpolates existing values, so it
   cannot create new extremes: unconditionally stable.
4. **Project** again, since advection disturbs incompressibility.
5. **Advect the dye** the same way, and fade it a little.

The price of stability is **numerical damping**: interpolation blurs a
little every step, so small swirls fade faster than in a real fluid.

## How it works

- [`fluid.js`](fluid.js): the `Fluid` class, a direct transcription of
  Stam's "Real-Time Fluid Dynamics for Games" (2003) solver for a box with
  walls: `diffuse` and `project` share a Gauss-Seidel `relax`; `advect`
  traces back and interpolates bilinearly; `boundary` reflects velocity at
  the walls so nothing flows out.
- [`main.js`](main.js): the sketch (see `docs/web-runtime.md`). It sizes the
  grid to the pane's aspect, turns drags into velocity and coloured dye
  (`splat`), runs two swaying jets from the bottom, and draws the dye with
  a soft tone curve, scaled up with smoothing.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Viscosity | Thickness: higher spreads motion out and damps it |
| Solver iterations | Gauss-Seidel iterations for diffusion and pressure |
| Dye fade | Dye kept per step |
| Ambient jets | Two rising jets, so something moves without the pointer |
| Cells across | Grid resolution: finer shows more detail and costs more |

## What to look for

- **Mushroom clouds.** A jet's front rolls up into a vortex ring, the
  classic shape of a rising plume.
- **Few iterations** (preset): the pressure solve is cut short, so the
  velocity keeps some divergence, and the dye visibly compresses and
  spreads, which an incompressible fluid cannot do.
- **Honey**: high viscosity, and drags push the whole fluid along.
- **Damping**: the swirls are smoother than real smoke. Compare with GPU
  Fluid, which adds vorticity confinement.

## Limits

- CPU and JavaScript: a 160-cell-wide grid at 60 fps.
- First-order accurate, heavily damped; production solvers use higher-order
  advection (BFECC, MacCormack) or particle-grid hybrids (FLIP, APIC).
- Velocities are stored at cell centres (a collocated grid); a staggered
  (MAC) grid couples pressure and velocity better.

## References

- Jos Stam, "Stable Fluids", SIGGRAPH (1999).
- Jos Stam, ["Real-Time Fluid Dynamics for Games"](https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/GDC03.pdf), GDC (2003).
- Robert Bridson, *Fluid Simulation for Computer Graphics* (2nd ed., 2015).
