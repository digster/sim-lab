# Simulated Drops

Drops that remember: the water on the pane is state, updated step by step,
so drops really grow, merge, slide and leave trails.

## The idea

The pane is a grid of cells about 12 pixels across (the buffer `water`, a
twelfth of the pane's resolution), and each cell holds at most one drop: its
**mass** and where its **centre** is within the cell. Each step is a small
cellular automaton:

1. **Pinned or sliding.** A drop lighter than *Stickiness* stays put: the
   glass pins it. A heavier one slides down by `v = 0.04 + 0.12 (m − m₀)`
   cells per step (capped at half a cell), and drifts a little sideways at
   random.
2. **Moving on.** When a sliding drop's centre crosses into the cell below
   (or beside), it moves there, leaving `min(0.1 m, 0.12)` of its mass
   behind: the trail of droplets real drops leave.
3. **Merging.** Drops that end up in the same cell become one: masses add,
   centres average by mass. A sliding drop meeting a droplet in its path
   swallows it and gets heavier, so it speeds up.
4. **Rain, pouring, drying.** Rain adds a small drop to a cell now and then
   (merging with whatever is there); pressing the pointer pours water; the
   smallest droplets evaporate slowly, so the glass does not fill up.
5. **Wet glass.** Where water passed, the glass is wet for a while and has
   no fog.

On a GPU every cell is updated at once, so a cell cannot "send" its drop to
a neighbour. Instead each cell **gathers**: it keeps its own drop if the
drop stays (or the residue if it left), and adds any neighbour's drop that
moves into it. Every cell works out its neighbours' moves with the same
hash of cell and step, so sender and receiver always agree, and mass is
conserved (apart from rain in, evaporation, and drops leaving at the
bottom).

## How it works

- [`water.frag`](water.frag): the automaton above. `plan` decides what a
  cell's drop does this step; `main` gathers.
- [`image.frag`](image.frag): draws each drop in the 5×5 cells around the
  pixel as a paraboloid lens of radius `0.42 √m` cells (a drop spreads on
  the glass, so its area, not its height, grows with mass), the tallest
  where they overlap, slightly elongated while sliding. Wetness, read
  bilinearly, clears the fog. [`../shared/window.glsl`](../shared/window.glsl)
  does the rest.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Rain | How often new drops land |
| Stickiness | The mass a drop needs to slide (1 ≈ a drop 0.84 cells across) |
| Steps per frame | Simulation speed; 0 pauses it |
| Refraction, Fog, Fog blur | As in the other algorithms |
| Show | The window, the water height, or the wet trails |

Press and hold on the pane to pour water there: a drop grows under the
pointer until it is heavy enough to run.

## What to look for

- **Snowballing.** A drop that starts sliding gathers the droplets below it
  and accelerates: watch one cross a dense patch.
- **Trails.** Every sliding drop leaves a dotted line of droplets and a
  clear wet stripe through the fog (*Show: Wet trails*); a later drop often
  follows an earlier one's trail, because the residue there merges into it.
- **Stickiness.** *Slippery glass* drains as many thin streams; *Sticky
  glass* collects big drops that hang a long time, then go all at once.

## Limits

- One drop per cell: drops are at most a few cells across, move cell by
  cell, and two drops side by side in neighbouring cells only merge when
  one moves into the other.
- No surface tension shaping the drops: they are drawn as round lenses
  whatever happened to them.
- The pane-sized grid starts over when the pane changes size.

## References

- Huamin Wang, Peter J. Mucha and Greg Turk, "Water drops on surfaces",
  SIGGRAPH (2005).
- Kazufumi Kaneda, Shinya Ikeda and Hideo Yamashita, "Animation of water
  droplets moving down a surface", Journal of Visualization and Computer
  Animation (1999): a discrete-cell model of the same kind.
- Pierre-Gilles de Gennes, Françoise Brochard-Wyart and David Quéré,
  *Capillarity and Wetting Phenomena* (2004), chapter 3 (pinning).
