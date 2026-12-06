# Hydraulic Erosion

Rain falls on the mountains and runs off as a thin sheet of water, which
gathers into streams, dissolves soil where it runs fast and drops it where
it slows. Valleys cut into the slopes and branch into each other; hollows
fill with lakes. Simulated on a 256×256 grid on the GPU and drawn in 3D,
water included.

## The idea

Mei, Decaudin and Hu (2007) made hydraulic erosion fast enough to watch by
simulating the water as a **shallow sheet** on the height grid, moved by
**virtual pipes** (O'Brien and Hodgins, 1995): every cell is joined to its
four neighbours by pipes, and the flow in a pipe speeds up in proportion to
the difference in water level at its ends. Water carries **sediment**:

- Fast water on a steep slope can carry a lot (its **capacity**). Below
  capacity, it dissolves ground into the water; above it, it drops some.
- The sediment moves with the water.
- Water evaporates; what it carried settles.

Rivers are not programmed: they appear because water collecting in a
slight dip runs faster, digs the dip deeper, and so collects more water.

## How it works

Each step runs four passes over 256×256 float buffers (the shared code is
in [`hydraulic.glsl`](hydraulic.glsl)), after a 1×1 pass that finds the
land under the pointer ([`../shared/aim.frag`](../shared/aim.frag)):

1. **Flow** ([`flux.frag`](flux.frag)). Rain adds a little water to every
   cell (unevenly, and a cloudburst under the pointer). Each pipe's flow
   grows by `DT · cell · g · Δh` (Δh: the difference in water surface,
   ground plus water) and keeps 99.5% of its old flow, a little friction.
   If the four pipes would drain more than the cell holds, they are scaled
   down to drain exactly what it holds. Water flows off low edges of the
   square.
2. **Water and soil** ([`water.frag`](water.frag)). The depth changes by
   what flows in minus what flows out. The velocity is the flow through the
   cell over its cross-section of water. The capacity is
   `C = 0.015 · Kc · sin(slope) · |velocity| · min(depth / 0.01, 1)`
   (with a minimum slope, so flat water still carries a little, and less
   in a thin film). The water dissolves `erosion × 0.1 × (C − s)` of ground
   if it carries less than `C`, or drops `deposition × 0.1 × (s − C)` if it
   carries more.
3. **Carry and dry** ([`moved.frag`](moved.frag)). The ground's new height is
   what pass 2 traded: `b + s − s_new`, so soil is conserved at the cell.
   Sediment moves with the water by looking back along the velocity and
   interpolating there (semi-Lagrangian advection, as in Stable Fluids).
   Water evaporates by a fixed fraction per step.
4. **Banks collapse** ([`ground.frag`](ground.frag)). Water on a grid can
   cut one cell far below its neighbours, or leave one standing far above
   them, and those needles feed on themselves. Real banks cannot stand that
   steep, so the ground then slips as in Thermal Erosion wherever it is
   steeper than *Steepest bank*. Mei et al. combine the two the same way.

The mesh ([`land.vert`](land.vert)) puts a vertex on each cell at the height
of its ground plus water; [`land.frag`](land.frag) darkens wet ground and
covers ground under more than about a centimetre of water (0.01 units) with
water that is blue-green when clear and brown when silty, and reflects the
sky at grazing angles.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Rain | How much falls (0 stops it; existing water keeps flowing) |
| Evaporation | How fast water dries. Low: rivers reach further and lakes grow |
| Carrying capacity | `Kc`: how much sediment fast water can hold. Higher digs deeper valleys |
| Erosion rate, Deposition rate | How quickly water picks up and drops soil towards its capacity |
| Steepest bank | Steeper slopes collapse (20° to 80°). Low: soft, rounded valleys; high: sharper cuts, and more needle-like artefacts |
| Steps per frame | Simulation speed |
| Show | The landscape, water depth, sediment carried, or erosion and deposition |

## What to look for

- **Valleys from nothing.** In the first ten seconds, gullies appear on the
  slopes and join into branching valleys that drain to the edges.
- **Lakes.** Water fills the closed hollows of the starting range and
  stands there; sediment settles out of it. In *Show: Erosion and
  deposition* (red lowered, blue raised, up to 1 unit) the slopes all turn
  red while the lake beds stay pale: what the slopes lose ends up there or
  leaves over the edges.
- **Water depth.** *Show: Water depth* picks out the drainage network: the
  sheet on the slopes is thin, the streams in the valleys deeper.
- **Cloudburst.** Press and hold on a slope: a flood runs down it and cuts
  its own channel.
- **Too much of a good thing.** Leave it running for a minute: the range is
  worn down and the valleys fill with water. Restart to begin again.

## Limits

- Shallow water only: no waterfalls, waves or momentum to speak of.
- Rain erodes every slope as a thin sheet, so the whole range is lowered,
  not only the valleys; real hillslopes erode much more slowly than
  channels.
- One kind of ground: no hard rock layers, no vegetation.
- Advection of sediment is not exactly conservative (interpolation), so a
  little sediment appears or vanishes in fast flows.

## References

- Xing Mei, Philippe Decaudin and Bao-Gang Hu, "Fast Hydraulic Erosion
  Simulation and Visualization on GPU", Pacific Graphics (2007).
- James F. O'Brien and Jessica K. Hodgins, "Dynamic Simulation of
  Splashing Fluids", Computer Animation (1995): the virtual pipe model.
- Ondřej Šťava et al., "Interactive Terrain Modeling Using Hydraulic
  Erosion", Symposium on Computer Animation (2008).
- F. Kenton Musgrave, Craig E. Kolb and Robert S. Mace, "The Synthesis and
  Rendering of Eroded Fractal Terrains", SIGGRAPH (1989).
