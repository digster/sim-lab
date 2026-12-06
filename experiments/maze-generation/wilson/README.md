# Wilson

Loop-erased random walks: from a cell outside the maze, wander at random
until the walk hits the maze, forgetting any loops it makes, then carve
the path in. Every possible maze comes out equally often.

## The idea

David Wilson (1996) found a way to pick a spanning tree uniformly at
random, every one of the grid's spanning trees as likely as any other:

1. Put one random cell in the maze.
2. From a cell not yet in it, take a random walk (each step to a random
   neighbour) until it steps onto a cell of the maze. Whenever the walk
   steps back onto its own path, erase the loop: forget everything since
   its earlier visit to that cell.
3. Carve the loop-erased path into the maze. Repeat from another cell
   outside, until all are in.

Uniformity is not obvious (it comes from a correspondence between
loop-erased walks and the spanning trees' probabilities), but the test
checks it: on a 3 × 3 grid, all 192 trees appear about equally often.

## How it works

[`main.ts`](main.ts): the walk as an array plus each cell's position in it
(`onPath`), so a loop is erased by truncating the array. The walk is drawn
orange as it wanders. The maze, the measurements and the drawing are shared:
[`../shared/maze.ts`](../shared/maze.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cells across | Width of the maze; the rows follow the pane's shape |
| Steps per frame | How many events a frame (5000: build at once) |
| Seed | Which maze (a click moves on to the next) |
| Show the solution | The path from the entrance to the exit |

## What to look for

- **The unbiased maze**: 29.3% dead ends, 39% straight corridors, a
  solution of 10.8% of the cells (averaged over 20 mazes of 40 × 25):
  what a "typical" maze of this grid looks like.
- **Uniform, measured**: 38,400 mazes of 3 × 3 included all 192 possible
  ones, with χ² = 161 (a uniform choice averages 191, give or take 20).
- **Slow start**: the first walk has a single target cell and wanders the
  whole grid looking for it; each walk after that has a bigger maze to hit
  and is quicker. Aldous-Broder (one random walk over the whole grid,
  carving into unvisited cells) is also uniform, but its end is the slow
  part instead.

## Limits

- The first walks can take a long time on big grids (on average about
  the grid's cover time).
- Uniform mazes are not necessarily good puzzles: no texture to exploit,
  but no designed difficulty either.

## References

- David Bruce Wilson, "Generating random spanning trees more quickly than
  the cover time", Symposium on Theory of Computing (1996).
- David J. Aldous, "The random walk construction of uniform spanning trees
  and uniform labelled trees", SIAM Journal on Discrete Mathematics 3
  (1990); Andrei Broder, "Generating random spanning trees", FOCS (1989).
- Jamis Buck, "Maze Generation: Wilson's Algorithm" (2011).
