# Kruskal

Start with every cell walled off on its own; knock down walls in random
order, but only between cells that are not yet connected. Regions appear
everywhere and merge.

## The idea

Kruskal's algorithm (1956) builds a minimum spanning tree by taking edges
cheapest first, skipping any that would close a loop. With the edges in
random order instead:

1. List every wall between two neighbours; shuffle the list.
2. For each wall in turn: if the cells on its two sides are in different
   regions, knock it down and merge the regions; otherwise leave it (it
   would make a loop).

Which region a cell belongs to is kept in a **union-find** structure:
each cell points to another in its region, ending at a representative;
two cells are connected exactly when they lead to the same one. With path
halving, each check takes nearly constant time.

## How it works

[`main.ts`](main.ts): the walls, shuffled (Fisher-Yates); `find` with path
halving; `parent[ra] = rb` merges. The maze, the measurements and the drawing are shared:
[`../shared/maze.ts`](../shared/maze.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cells across | Width of the maze; the rows follow the pane's shape |
| Steps per frame | How many events a frame (5000: build at once) |
| Seed | Which maze (a click moves on to the next) |
| Show the solution | The path from the entrance to the exit |

## What to look for

- **Fragments everywhere**: unlike the growing algorithms, carving happens
  all over the grid from the start, in short pieces that join up.
- **Texture between Prim's and Wilson's**: 30.3% dead ends, solution 10.3%
  of the cells (averaged over 20 mazes of 40 × 25).

## Limits

- Needs the whole list of walls and a region per cell: memory in
  proportion to the maze.
- Not uniform.

## References

- Joseph B. Kruskal, "On the shortest spanning subtree of a graph and the
  traveling salesman problem", Proceedings of the American Mathematical
  Society 7 (1956).
- Robert E. Tarjan, "Efficiency of a good but not linear set union
  algorithm", Journal of the ACM 22 (1975): union-find.
- Jamis Buck, "Maze Generation: Kruskal's Algorithm" (2011).
