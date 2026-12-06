# Thermal Erosion

Rock breaks loose and slides downhill wherever the ground is steeper than
it can stand, until it is not. The simplest erosion: no water, only
gravity.

## The idea

Frost, heat and plant roots crack rock; the loose pieces (**talus** or
scree) fall and slide until they come to rest on a slope no steeper than
their **angle of repose**: about 34° for dry sand and gravel, steeper for
angular rock. Below every cliff there is an apron of scree at that angle.

Musgrave, Kolb and Mace (1989) turned this into a rule on a height grid,
called *thermal* erosion after the weathering that loosens the rock: a cell
that is higher than a neighbour by more than the **talus height** `T` (the
largest drop the material can stand between neighbouring cells) sends some
of its material to it. Repeat, and every slope steeper than the angle
relaxes to it.

## How it works

The heights live in a 256×256 buffer (`land`, [`thermal.frag`](thermal.frag)),
starting from the shared mountain range (`startingHeight` in
[`../shared/land.glsl`](../shared/land.glsl)). Each step, for each cell:

1. Compare it with its eight neighbours. The drop to a neighbour at distance
   `L` (one cell, or √2 diagonally) is too steep if it is more than `T·L`,
   where `T = tan(angle of repose) × cell size`. Call the excess `e`.
2. The cell sends away `rate × (largest e) / 2`, shared among the too-steep
   neighbours in proportion to their `e`. Halving it means two cells never
   swap places in one step.
3. A GPU cell can only write itself, so it **gathers**: it subtracts what it
   sends, and adds what each neighbour sends it, working out the
   neighbour's sending from the neighbour's own neighbours (`share`). Both
   sides compute the same number from the same inputs, so what leaves one
   cell arrives at another exactly, and nothing slides off the edges: the
   amount of rock never changes, except where you add some.

The mesh ([`land.vert`](land.vert)) puts one vertex on each cell and takes
its normal from the neighbouring heights. Pressing on the land adds rock in
a small disc under the pointer each step (found once per step by
[`../shared/aim.frag`](../shared/aim.frag)).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Angle of repose | The steepest slope that stands (15° to 60°); changing it starts over |
| Rate | How much of the excess moves each step (0.05 to 1) |
| Steps per frame | Simulation speed (0 pauses the slumping, not the drawing) |

## What to look for

- **Peaks become cones.** The sharp summits of the starting range slump
  within seconds into rounded cones whose sides all sit at one angle.
- **Valleys stay valleys.** Thermal erosion only moves material downhill to
  the next cell: it never digs a channel or joins two valleys. Compare with
  Hydraulic Erosion.
- **Make a pile.** Press and hold on flat land: the rock you drop spreads
  into a cone at the angle of repose and keeps that shape as it grows. Try
  *Slumping mud (20°)* against *Steep rock (50°)*.

## Limits

- One material: real slopes mix rock, soil and vegetation with different
  angles.
- Eight neighbours and a fixed cell size, so slopes along the diagonals
  relax slightly differently from those along the axes.
- No sense of time: the rate is per step, not per year.

## References

- F. Kenton Musgrave, Craig E. Kolb and Robert S. Mace, "The Synthesis and
  Rendering of Eroded Fractal Terrains", SIGGRAPH (1989).
- Jacob Olsen, "Realtime Procedural Terrain Generation", University of
  Southern Denmark (2004): thermal erosion with talus thresholds for games.
- Ralph A. Bagnold, *The Physics of Blown Sand and Desert Dunes* (1941), on
  the angle of repose.
