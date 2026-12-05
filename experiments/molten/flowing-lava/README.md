# Flowing Lava

Lava erupting at the top of a valley and flowing down it, cooling as it
goes. A simulation on a grid, drawn as a 3D surface lifted by the lava.

## The idea

**Flow.** Lava is treated as a shallow fluid on the ground, with the
"virtual pipes" model (O'Brien and Hodgins 1995; Mei, Decaudin and Hu 2007
used it for erosion on the GPU). A pipe joins each pair of neighbouring
cells; the flow in it is pushed by the difference in surface height
(ground plus lava) and carried over from one step to the next, damped
because lava is viscous. A cell never sends more than it holds, so the
lava's volume is conserved (apart from the vent and the valley's bottom
edge).

**Stiffening.** Lava's viscosity rises steeply as it cools, and below about
700 °C it has crusted over and stops. The push in each pipe is scaled by a
fluidity that falls from 1 at 1100 °C to 0 at 700 °C.

**Heat.** Temperature travels with the lava and mixes by volume: each cell
keeps the heat that stays and gains the heat that arrives. Lava loses heat
from its top, so a cell loses a share of its excess heat that grows as it
gets thinner: flow fronts and edges freeze first.

Together these make lava behave like lava: the cooled edges stop and form
banks (levées) that channel the flow, and the front spreads in lobes.

## How it works

Two buffer passes per step and a mesh (see the shader runtime's
[buffers](../../../docs/shader-runtime.md#buffers-shaders-that-keep-state);
the mesh reads the simulation in its vertex stage):

- [`terrain.glsl`](terrain.glsl): the valley (a winding channel falling
  3.5 units over 20, with rough ridges) and the vent, shared by all passes.
- [`flux.frag`](flux.frag): each cell's outflow to its four neighbours
  (the buffer `flux`), pushed by surface height differences, damped,
  scaled by fluidity, limited to what the cell holds.
- [`flow.frag`](flow.frag): moves lava and heat (the buffer `lava`:
  thickness, temperature), erupts at the vent, cools, and heats the lava
  under the pointer (the pointer's point on the surface is found by
  marching the camera ray).
- [`lava.vert`](lava.vert): a 192×192 grid lifted to ground plus lava.
- [`lava.frag`](lava.frag): lava glows at its temperature under a crust
  that darkens it as it cools, with glowing cracks; bare ground is dark
  rock under a dusk sky ([`sky.frag`](sky.frag)).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Eruption rate | Lava the vent supplies |
| Cooling | How fast lava loses heat |
| Steps per frame | Simulation speed; 0 pauses it |
| Exposure | Which temperatures land in range (−7.5 stops by default: fresh lava is very bright) |
| Show | The flow, its temperature (black 20 °C, white 1150 °C), or its thickness |

Press and hold on the lava to heat it again: a crusted lobe re-melts and
moves on.

## What to look for

- **Hot core, cool front.** Fresh lava from the vent is yellow, the
  advancing front red and crusted, older parts dark.
- **Banks.** Watch the edges: they cool and stop, and the hot lava keeps
  flowing between them.
- **Runny and stiff.** *Runny (hot basalt)* travels far down the valley;
  *Stiff (fast cooling)* builds a short, thick flow.

## Limits

- One layer: a crust cannot form over flowing lava (it is the whole
  column's temperature that stiffens it).
- A fluidity ramp rather than a real viscosity law; the numbers are tuned
  to look right, not measured.
- The grid is 192×192: the lava's smallest features are a cell wide.

## References

- James F. O'Brien and Jessica K. Hodgins, "Dynamic Simulation of
  Splashing Fluids", Computer Animation (1995): the pipe model.
- Xing Mei, Philippe Decaudin and Bao-Gang Hu, "Fast Hydraulic Erosion
  Simulation and Visualization on GPU", Pacific Graphics (2007).
- Harry Pinkerton and R. S. J. Sparks, "Field measurements of the rheology
  of lava", Nature (1978).
