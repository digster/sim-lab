# Recursive Division

Start with an empty room and build walls: split it with a wall that has
one gap, then split each half the same way, until every room is a single
cell wide. The only generator here that adds walls instead of carving
passages.

## The idea

A divide-and-conquer construction:

1. The whole grid is one empty room (every passage open).
2. Split the room with a wall across its shorter side (either side, at
   random, if it is square), at a random position, leaving one random gap.
3. The wall cuts the room into two, connected only through the gap. Split
   each the same way; stop at rooms one cell wide or tall.

Each split keeps everything connected (through the gap) and adds no loop
inside either half, so the result is a perfect maze too.

## How it works

[`main.ts`](main.ts): rooms to divide on a stack (x, y, width, height); a
horizontal wall closes the south passages of one row of cells except the
gap, a vertical one the east passages of one column. The maze, the measurements and the drawing are shared:
[`../shared/maze.ts`](../shared/maze.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cells across | Width of the maze; the rows follow the pane's shape |
| Steps per frame | How many events a frame (5000: build at once) |
| Seed | Which maze (a click moves on to the next) |
| Show the solution | The path from the entrance to the exit |

## What to look for

- **Long straight walls**: the first split crosses the whole maze, and
  the solution has to go through its one gap; the early walls are visible
  at a glance.
- **Boxy regions**: rooms within rooms, each with a single way in.
- **Texture**: 26.8% dead ends and a solution of 13.1% of the cells
  (averaged over 20 mazes of 40 × 25), but the large-scale structure is
  what makes it recognisable.

## Limits

- The long walls make the maze easier to read than its numbers suggest.
- Wall-adding cannot make the organic, winding shapes of the carving
  algorithms.

## References

- Jamis Buck, "Maze Generation: Recursive Division" (2011).
- Walter D. Pullen, "Think Labyrinth!" (astrolog.org).
