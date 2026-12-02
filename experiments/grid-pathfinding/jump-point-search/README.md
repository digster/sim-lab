# Jump Point Search

A* for grids where every move of the same kind costs the same (Harabor and
Grastien, 2011). It finds the same shortest paths as A*, but queues only a
handful of *jump points*, skipping the thousands of cells A* would queue
along symmetric routes.

## The idea

On a uniform grid many shortest paths are **symmetric**: right-right-up
costs the same as right-up-right. A* explores all of them. JPS explores
one of each, by two rules:

1. **Pruning.** A cell reached by moving in direction `d` only considers
   the neighbours that no other optimal path could reach more cheaply:
   straight on (and the diagonals beside it), plus *forced neighbours*,
   cells that become reachable because an obstacle next to the path has
   just ended.
2. **Jumping.** Instead of queueing the next cell, keep going in `d` until
   reaching the goal, a wall, or a cell with a forced neighbour. That cell
   is a **jump point** and is queued; the cells passed over are not. A
   diagonal jump also, at every step, jumps straight along each of its two
   components, and stops if either finds a jump point.

Between jump points the path is a straight or diagonal run, so the A*
search over jump points yields the full path.

## How it works

[`main.ts`](main.ts): `successors` prunes by direction, `jump` scans (and
records the cells it passes, shown dark blue: *scanned*, not expanded),
and `search` is A* over jump points with the costs of the runs between
them. Two variants: with diagonal moves, without corner cutting (as
everywhere in this experiment); and without diagonals, where a vertical
jump also looks sideways at each step. The pruning and jumping rules follow
PathFinding.js's JumpPointFinder variants. `../tests/paths.test.mjs` checks
on 600 random grids that its paths cost exactly as much as Dijkstra's and
A*'s, with and without diagonals.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Map, Map seed | The layout |
| Diagonal moves | The 8-connected or 4-connected variant |
| Heuristic | As for A* |
| Steps per frame, Cell size | Animation speed and grid size |

## What to look for

- **Expanded versus scanned.** The caption counts both: a few jump points
  expanded, hundreds of cells scanned. Scanning is cheap (no queue), which
  is where the speed comes from.
- **Open maps** are where it shines: long jumps, almost no queue.
- **Random walls**: forced neighbours everywhere, so jump points are dense
  and the advantage shrinks.

## Limits

- Only for uniform-cost grids: no terrain costs.
- The pruning rules depend on the movement rules (corner cutting or not);
  get them wrong and paths stop being optimal.

## References

- Daniel Harabor and Alban Grastien, "Online Graph Pruning for
  Pathfinding on Grid Maps", AAAI (2011).
- Daniel Harabor and Alban Grastien, "Improving Jump Point Search", ICAPS
  (2014).
- Xueqiao Xu, [PathFinding.js](https://github.com/qiao/PathFinding.js): JavaScript implementations of these variants.
