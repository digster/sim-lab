# A*

Dijkstra with a sense of direction (Hart, Nilsson and Raphael, 1968): rank
cells by the cost travelled **plus an estimate of the cost left**. It still
finds a shortest path, as long as the estimate never overestimates, and
expands far fewer cells.

## The idea

Each frontier cell is ranked by

```
f = g + h
```

`g` is the cost from the start (as in Dijkstra); `h` is a **heuristic**
estimate of the cost from the cell to the goal. Expanding the smallest `f`
first steers the search towards the goal. If `h` is **admissible** (never
more than the true remaining cost), the first time the goal is expanded its
path is optimal; if it is also **consistent** (`h` drops by at most the move
cost along any move), no cell ever needs expanding twice.

Heuristics on a grid, for `dx`, `dy` cells to go:

| Heuristic | Formula | Exact on |
|-----------|---------|----------|
| Octile | `max + (√2 − 1)·min` | An empty 8-connected grid |
| Manhattan | `dx + dy` | An empty 4-connected grid |
| Euclidean | `√(dx² + dy²)` | Free movement (an underestimate on grids) |
| Zero | `0` | Nothing: A* becomes Dijkstra |

**Ties.** In open areas many cells share the same `f`. Breaking ties
towards the larger `g` (cells further along) makes A* run straight at the
goal instead of spreading across the band.

## How it works

[`main.ts`](main.ts): the Dijkstra loop with `f = g + h` as the priority
and `g` as the tiebreak (`Heap.push(cell, f, g)` in
[`../shared/grid.ts`](../shared/grid.ts), where `toGoal` computes `h`).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Map, Map seed | The layout |
| Diagonal moves | Eight directions or four |
| Heuristic | Octile, Manhattan, Euclidean or Zero |
| Steps per frame, Cell size | Animation speed and grid size |

## What to look for

- **A narrow band**, not a disc: compare with Dijkstra on an open map.
- **The heuristic's quality.** Euclidean is admissible but further below
  the truth than Octile, so A* expands more cells. Zero turns A* into
  Dijkstra. Manhattan with diagonal moves overestimates: fewer cells,
  but the path can be longer than optimal (the caption shows its cost).
- **Walls between start and goal**: the search presses against the wall
  until the cells along it are used up, then flows around it.

## Limits

- Memory and time grow with the explored region; large maps use
  hierarchical methods (HPA*), precomputation, or Jump Point Search.
- A heuristic only knows distance, not walls: in mazes A* is little better
  than Dijkstra.

## References

- Peter Hart, Nils Nilsson and Bertram Raphael, "A Formal Basis for the
  Heuristic Determination of Minimum Cost Paths", *IEEE Transactions on
  Systems Science and Cybernetics* (1968).
- Amit Patel, [*Heuristics*](http://theory.stanford.edu/~amitp/GameProgramming/Heuristics.html) (Amit's A* pages).
