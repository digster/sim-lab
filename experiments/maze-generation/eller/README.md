# Eller

One row at a time, remembering only which cells of the current row are
already connected: join some neighbours across, carve down at least once
from every group. A maze of any length in constant memory.

## The idea

Marlin Eller's algorithm (1982) never looks back more than one row. Each
cell of the current row carries a **set** label: cells with the same label
are already connected through the rows above. For each row:

1. Give every cell without a set a new one of its own.
2. Walk along the row; between neighbours in different sets, carve the
   wall at random (half the time) and merge the two sets. Never between
   cells of the same set: that would close a loop.
3. Carve down into the next row from each set at least once (otherwise
   that set would be cut off for good), and from the set's other cells
   half the time. The cells below inherit the set.

On the last row, join every pair of neighbours still in different sets, so
everything ends up connected.

## How it works

[`main.ts`](main.ts): `sets` is one row of labels; merging relabels the
row; the cells carved down into get their set in `below`, which becomes
the next row's `sets`. The current row is drawn highlighted. The maze, the measurements and the drawing are shared:
[`../shared/maze.ts`](../shared/maze.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cells across | Width of the maze; the rows follow the pane's shape |
| Steps per frame | How many events a frame (5000: build at once) |
| Seed | Which maze (a click moves on to the next) |
| Show the solution | The path from the entrance to the exit |

## What to look for

- **Row by row**: the maze sweeps down the pane, finished above, empty
  below.
- **A horizontal grain**: 49% of corridors run straight, the most here
  (averaged over 20 mazes of 40 × 25), many of them along rows; the bottom
  row, where every set is joined, is often one long corridor.
- **Constant memory**: only the current row is needed, so the maze could
  go on downwards forever, generated as it scrolls into view.

## Limits

- The join and carve-down probabilities (both one half here) set the
  texture: higher join chances give longer horizontal corridors.
- The forced joins on the last row leave a recognisable long corridor.

## References

- Jamis Buck, "Maze Generation: Eller's Algorithm" (2010).
- Walter D. Pullen, "Think Labyrinth!" (astrolog.org), on Eller's
  algorithm and the 1982 original.
