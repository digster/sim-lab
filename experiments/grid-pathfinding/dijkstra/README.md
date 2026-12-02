# Dijkstra

Uniform-cost search (Dijkstra, 1959): always expand the cell closest to the
start. It knows nothing about where the goal is, so it floods outwards
evenly in every direction until the goal is reached, and the path it
returns is always a shortest one.

## The idea

Each cell has `g`, the cost of the best route found to it so far (∞ at
first, 0 at the start). Repeatedly:

1. take the frontier cell with the smallest `g` from a priority queue;
2. **expand** it: its `g` is now final, because every other route to it
   would pass through a frontier cell that is already at least as far, and
   costs are never negative;
3. for each neighbour, if `g + move cost` beats the neighbour's `g`,
   record it (and where it came from) and queue the neighbour.

Stop when the goal is expanded, and follow the *came from* links back to
the start.

## How it works

[`main.ts`](main.ts) is the search, a generator yielding an `open` event
for each queued cell and a `close` for each expanded one;
[`../shared/grid.ts`](../shared/grid.ts) provides `neighbours` (moves
without corner cutting), the `Heap` and `reconstruct`, and the sketch that
animates the events (yellow: frontier; blue to teal: expanded, early to
late; red: the path). There is no decrease-key: a cell found again more
cheaply is pushed again, and its stale entries are skipped.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Map, Map seed | Scattered blocks, random walls, a maze, rooms, or empty; the seed picks the layout |
| Diagonal moves | Eight directions (√2 each diagonal) or four |
| Heuristic | Unused by Dijkstra (kept so all four share their settings) |
| Steps per frame | Animation speed: events processed per frame |
| Cell size | In points |

## What to look for

- **The disc.** The expanded region grows evenly in path distance: a
  diamond with four directions, an octagon with eight, bent around walls.
- **Wasted work.** It expands everything closer than the goal, including
  everything behind the start. Compare with A*.
- **Mazes.** Here it does about as well as A*: the heuristic cannot see
  walls.

## Limits

- Expands every cell nearer than the goal: on large open maps, most of the
  map.
- Needs non-negative costs (with negative ones, Bellman-Ford).

## References

- Edsger W. Dijkstra, "A Note on Two Problems in Connexion with Graphs",
  *Numerische Mathematik* (1959).
- Thomas H. Cormen et al., *Introduction to Algorithms*, chapter on
  single-source shortest paths.
