# Maze Generation

Six ways to make a perfect maze, one with exactly one path between any two
cells. Watch each build; when it is done it is coloured by distance from
the entrance (top left, blue) to the farthest cell (red), with the
solution to the exit (bottom right) drawn over it and its texture measured.
Click for a new maze.

## The problem

Take a grid of cells, every cell walled off from its neighbours. A perfect
maze opens just enough walls that every cell can be reached from every
other, and no more: no loops, so between any two cells there is exactly
one path. In graph terms: the cells are vertices, the possible passages
are edges, and a perfect maze is a **spanning tree** of the grid (n cells,
n − 1 passages, connected).

A 40 × 25 grid has astronomically many spanning trees. Each algorithm here
picks one, and each has a bias, a texture: long corridors or short spurs,
a winding solution or a direct one, a grain along the rows. The biases are
the interesting part; they come straight from how the algorithm works.

## The algorithms

All six share [`shared/maze.ts`](shared/maze.ts): the maze (a passage flag
for each cell's east and south side), a seeded random number generator,
the measurements, and the sketch, which replays an algorithm's events a
few a frame. Each algorithm's `main.ts` is one generator function.

Texture, averaged over 20 mazes of 40 × 25
([`tests/maze.test.mjs`](tests/maze.test.mjs) `--report`). Dead ends: cells
with one exit. Straight: corridor cells (two exits) where the corridor
goes straight on. Solution: the path from the entrance to the exit, as a
share of all cells.

| Algorithm | How | Dead ends | Straight corridors | Solution | Memory |
|-----------|-----|-----------|--------------------|----------|--------|
| [Depth-First](depth-first/README.md) | Random walk to unvisited cells, backing up at dead ends | 10.4% | 39% | 27.2% | a stack of up to every cell |
| [Prim](prim/README.md) | Grow from one cell, joining random frontier cells | 35.5% | 46% | 7.4% | the frontier |
| [Kruskal](kruskal/README.md) | Knock down random walls between unconnected regions | 30.3% | 38% | 10.3% | a union-find over all cells |
| [Wilson](wilson/README.md) | Loop-erased random walks into the maze | 29.3% | 39% | 10.8% | a walk |
| [Eller](eller/README.md) | Row by row, tracking which cells are connected | 28.1% | 49% | 11.5% | one row |
| [Recursive Division](recursive-division/README.md) | Split rooms with walls that have one gap | 26.8% | 38% | 13.1% | a stack of rooms |

All six make perfect mazes on every grid shape tested, including a single
row and a single column (the property test checks cells − 1 passages, all
cells reachable). Wilson's mazes are uniform: on a 3 × 3 grid, which has
192 spanning trees, 38,400 of them included all 192 with χ² = 161 (a
uniform choice averages 191, give or take 20); depth-first search produced
only 88 of the 192, with χ² = 55,184.

## What to look for

- **The solution's length.** Depth-first's winds through a quarter of the
  maze; Prim's runs almost straight across. Same grid, same number of
  passages.
- **The colours.** Distance from the entrance: depth-first's long corridors
  carry one colour far; Prim's and Kruskal's change colour in short steps.
- **Watching them build.** Depth-first snakes ahead and backs up; Prim
  grows like a crystal; Kruskal's fragments appear everywhere and merge;
  Wilson's first walk wanders for a long time before it finds the lone
  starting cell, then later walks are quick; Eller sweeps down a row at a
  time; recursive division splits the room again and again.
- **Bias you can see.** Eller's horizontal runs (49% of corridors straight,
  the most here); recursive division's long straight walls.

## Further reading

- Jamis Buck, *Mazes for Programmers* (2015), and his blog series "Maze
  Generation" (weblog.jamisbuck.org, 2010–2011): all six algorithms, and
  the idea of measuring texture.
- David Bruce Wilson, "Generating random spanning trees more quickly than
  the cover time", Symposium on Theory of Computing (1996).
- Walter D. Pullen, "Think Labyrinth!" (astrolog.org): a classification of
  maze algorithms and their properties.
- Joseph B. Kruskal (1956) and Robert C. Prim (1957): the minimum spanning
  tree algorithms the maze versions are randomised from.
