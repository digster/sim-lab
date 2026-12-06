# Prim

Grow the maze outward from one cell: keep a frontier of cells next to the
maze, pick one at random, join it to a random neighbour already in the
maze. Many short dead ends and a short, direct solution.

## The idea

Prim's algorithm (1957) builds a minimum spanning tree by repeatedly
adding the cheapest edge from the tree to a vertex outside it. With random
edge weights that gives a random spanning tree; the usual maze version
skips the weights and simply picks a random **frontier** cell:

1. Put a random cell in the maze; its neighbours form the frontier.
2. Take a random frontier cell, carve to a random neighbour of it that is
   already in the maze, and add its outside neighbours to the frontier.
3. Repeat until the frontier is empty.

The maze grows all around its edge at once, like a crystal, so branches
split off constantly and stay short.

## How it works

[`main.ts`](main.ts): the frontier is an array with a flag per cell;
taking a random element swaps it to the end and pops it. Frontier cells
are drawn blue. The maze, the measurements and the drawing are shared:
[`../shared/maze.ts`](../shared/maze.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cells across | Width of the maze; the rows follow the pane's shape |
| Steps per frame | How many events a frame (5000: build at once) |
| Seed | Which maze (a click moves on to the next) |
| Show the solution | The path from the entrance to the exit |

## What to look for

- **The most dead ends**: 35.5% of cells (averaged over 20 mazes of
  40 × 25).
- **The shortest solution**: 7.4% of the cells, close to the straight-line
  minimum; from the entrance you can often see roughly where to go.
- **Radial texture**: colours change in short steps outward from where
  growth began.

## Limits

- Not uniform: a frontier-cell choice favours some trees (as Kruskal's and
  depth-first's choices do).
- The frontier can hold a large share of the cells.

## References

- Robert C. Prim, "Shortest connection networks and some
  generalizations", Bell System Technical Journal 36 (1957).
- Jamis Buck, "Maze Generation: Prim's Algorithm" (2011).
