# Grid Pathfinding

The shortest route from A to B across a grid of walls, the problem behind
every game unit that walks around a building and every robot planning a
route. Four classic searches, animated cell by cell on the same maps.

## The problem

A grid is a graph: each open cell is a node, connected to its four (or
eight) open neighbours, with a cost per move (1 straight, √2 diagonal). A
shortest path is a cheapest sequence of moves. Exploring every possible
path is hopeless; the algorithms differ in **which cell to look at next**.

They all keep a **frontier** (cells reached but not yet expanded, in a
priority queue) and expand one cell at a time, adding its neighbours. The
ranking decides everything:

- by distance travelled, **g** (Dijkstra): optimal, but blind;
- by **g + h**, with **h** an estimate of the distance left (A*): optimal
  if `h` never overestimates, and far more focused;
- by **h** alone (greedy best-first): fast, not optimal;
- like A*, but over *jump points* only (Jump Point Search): optimal on
  uniform grids, with a tiny frontier.

## The algorithms

All four share [`shared/grid.ts`](shared/grid.ts): the grid, the maps (from
a seed, so they repeat), moves without corner cutting, heuristics, a
binary-heap priority queue, and the sketch itself (drawing, editing,
animation). Each algorithm's `main.ts` is only its search, written as a
generator that yields each cell it touches, so the sketch can animate it a
few steps per frame.

| Algorithm | Ranks by | Optimal | Cells expanded | Good at |
|-----------|----------|---------|----------------|---------|
| [Dijkstra](dijkstra/README.md) | g | Yes | Many: a disc around the start | Any costs; distances to everywhere |
| [A*](a-star/README.md) | g + h | Yes, with an admissible h | Few | The default for games and robots |
| [Greedy Best-First](greedy-best-first/README.md) | h | No | Very few in the open, many in dead ends | Speed when "a path" is enough |
| [Jump Point Search](jump-point-search/README.md) | g + h over jump points | Yes | Very few (plus cells scanned) | Uniform-cost grids |

## What to look for

- **The shape of the search.** Dijkstra floods a disc; A* a narrow band
  towards the goal; greedy a line; JPS a handful of points with long
  straight scans between them. The caption counts expanded cells.
- **Compare with linked cameras.** Open A* and **Compare with…** Dijkstra:
  the pointer edits both maps the same way (the same seed gives the same
  map), so you can draw a wall and watch both re-plan.
- **Mazes** (preset): with one route between any two cells, every
  algorithm must explore most dead ends; the heuristic barely helps.
- **Heuristics.** In A*, switch Octile (exact on an empty 8-connected grid)
  to Manhattan: with diagonal moves it overestimates, A* expands fewer
  cells, and the path can become longer than the shortest.

**Controls**: click and drag on empty cells to draw walls, on walls to
erase them; drag the green start or pink goal. With the output focused,
`Space` searches again and `N` makes a new map.

## Further reading

- Amit Patel, [*Introduction to A\**](https://www.redblobgames.com/pathfinding/a-star/introduction.html) (Red Blob Games): the best illustrated introduction.
- Edsger W. Dijkstra, "A Note on Two Problems in Connexion with Graphs",
  *Numerische Mathematik* (1959).
- Peter Hart, Nils Nilsson and Bertram Raphael, "A Formal Basis for the
  Heuristic Determination of Minimum Cost Paths" (1968).
- Daniel Harabor and Alban Grastien, "Online Graph Pruning for
  Pathfinding on Grid Maps", AAAI (2011).
