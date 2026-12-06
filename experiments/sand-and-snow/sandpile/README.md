# Sandpile

A heap of sand as a height field on the GPU: sand pours onto the middle of
a square (or wherever you press), and slides wherever the heap is too
steep. Still sand gives way above one angle and moving sand stops at a
lower one, so the heap grows in avalanches.

## The idea

Sand has two critical angles (Bagnold; Jaeger, Liu and Nagel, 1989):

- the **maximum angle of stability** θ_start (about 35° for dry sand): a
  still slope steeper than this gives way;
- the **angle of repose** θ_stop (about 32°): a moving slope keeps moving
  until it is no steeper than this.

So a heap fed slowly from the top does not slide steadily. Its flanks
steepen until somewhere they pass θ_start, an avalanche runs, and the
flank is left at θ_stop, to steepen again. Only the surface matters for
this, so the heap can be a grid of heights.

## How it works

Two buffer passes per step ([`aim.frag`](aim.frag), then
[`avalanche.frag`](avalanche.frag); shared code in [`pile.glsl`](pile.glsl)):

1. **Where sand lands.** A 1×1 pass marches the pointer's ray onto the sand
   while it is pressed; otherwise sand pours at the middle.
2. **Avalanche step.** Each cell of the 256×256 grid (3 units across) holds
   its height and whether it is moving.
   - A cell is moving next step if its slope is above θ_start, or above
     θ_stop (plus half a degree) while it or a neighbour is moving: moving
     sand sets steep sand next to it going.
   - A moving cell sends sand to its lower neighbours: its largest excess
     over the angle of repose, times *Slide rate*, halved, shared in
     proportion to each neighbour's excess. Every cell gathers what its
     moving neighbours send it, so sand is conserved; nothing leaves the
     square.
   - **"Too steep" is measured along the slope.** A cone at the angle of
     repose drops to a neighbour by tan(θ_stop) × distance × cos(angle
     between the neighbour's direction and downhill), so that is each
     neighbour's threshold, with downhill from a Sobel gradient. The first
     version used tan(θ_stop) × distance for every neighbour, as Thermal
     Erosion does: slopes facing between the grid's eight directions could
     then stand about 8% steeper, and heaps grew as octagonal pyramids.
3. **The mesh** ([`sand.vert`](sand.vert), [`sand.frag`](sand.frag)) puts a
   vertex on each cell; shadows come from a short march through the heights
   towards a low sun (25° up, below the flanks' angle, so a heap shades its
   far side).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Angle of repose (stops) | θ_stop |
| Maximum angle of stability (starts) | θ_start. Equal to θ_stop: no hysteresis, steady sliding |
| Pour rate | How fast sand lands |
| Slide rate | How much of the excess moves per step |
| Material | Sand, snow or gravel (colour only; the presets set the angles too) |
| Show | The pile, moving sand (red), or the slope as grey (0° black, 60° white, unlit) |
| Steps per frame | Simulation speed |

## What to look for

- **The flanks' angle.** Measured from *Show: Slope* after 20 s (median
  over the heap's pixels): 32.5° with the defaults (stops at 32°), 42.6°
  for *Wet snow* (42° and 52°), 33.4° for *No hysteresis* (33°).
- **Avalanches.** *Show: Moving sand*: patches of the flank go red and
  stop, different ones from frame to frame, rather than the whole flank
  sliding at once.
- **Press to pour elsewhere**: while you hold, sand lands under the pointer
  instead of the middle, and a second heap grows there (on a flank, it
  runs down into the first).

## Limits

- A height field: no overhangs, no tunnels, no grains in the air (the
  stream from the spout is not drawn).
- The rule is a cellular automaton tuned to look right, not a granular
  flow law: moving sand has no momentum, so avalanches do not run out
  beyond the toe of the slope.
- Fast pouring outruns the sliding: the heap's top grows a spike, because
  the flank only carries sand in proportion to how far it is above the
  angle of repose.

## References

- Ralph A. Bagnold, *The Physics of Blown Sand and Desert Dunes* (1941).
- H. M. Jaeger, C.-h. Liu and S. R. Nagel, "Relaxation at the Angle of
  Repose", Physical Review Letters (1989).
- Per Bak, Chao Tang and Kurt Wiesenfeld, "Self-Organized Criticality",
  Physical Review A (1988): the sandpile model of avalanches.
- F. Kenton Musgrave, Craig E. Kolb and Robert S. Mace, "The Synthesis and
  Rendering of Eroded Fractal Terrains", SIGGRAPH (1989): talus-based
  slumping on a height grid.
