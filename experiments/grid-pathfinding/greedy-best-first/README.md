# Greedy Best-First

Rank cells only by how close they **look** to the goal, ignoring how far the
search has come. It races towards the goal and, in the open, expands
hardly anything; but walls lead it into dead ends, and the path it returns
is whatever it stumbled along, often not the shortest.

## The idea

The frontier is ordered by `h` alone, the heuristic estimate of the
distance left. Each cell is queued once, when first reached, remembering
who reached it. The search always continues from the cell that looks
closest to the goal, so it heads straight there until something blocks it;
then it fills the pocket in front of the wall, cell by cell, until it finds
a way around.

Because it never compares the cost of different routes to the same cell,
the path is the first one found, not the cheapest.

## How it works

[`main.ts`](main.ts): a priority queue by `toGoal` (from
[`../shared/grid.ts`](../shared/grid.ts)), a `seen` set so each cell is
queued once, and `cameFrom` set on first sight.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Map, Map seed | The layout |
| Diagonal moves | Eight directions or four |
| Heuristic | Octile, Manhattan, Euclidean (Zero makes it breadth-first-ish) |
| Steps per frame, Cell size | Animation speed and grid size |

## What to look for

- **Speed in the open**: almost no cells expanded besides the path.
- **Traps**: draw a cup-shaped wall facing the start, between it and the
  goal. Greedy runs into the cup and fills it before escaping; A* hesitates
  less; Dijkstra does not care.
- **Path quality**: the caption's path cost, against A*'s on the same map
  (link the comparison). Rooms and random walls show it best.

## Limits

- Not optimal, and can be very wrong on maps with concave obstacles.
- Useful when any path will do and speed matters, or as a first guess to
  refine.

## References

- Judea Pearl, *Heuristics: Intelligent Search Strategies for Computer
  Problem Solving* (1984).
- Stuart Russell and Peter Norvig, *Artificial Intelligence: A Modern
  Approach*, chapter 3 (informed search).
