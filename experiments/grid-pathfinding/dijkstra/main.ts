/// <reference path="../../../sdk/web/simlab.d.ts" />
// Dijkstra's algorithm (1959) on a grid: uniform-cost search. The grid,
// maps, drawing and editing are in ../shared/grid.ts; this file is only the
// search, a generator that yields each cell it opens or expands.
//
// Every cell has a best-known distance from the start, g. Repeatedly take
// the unexpanded cell with the smallest g from a priority queue, expand it
// (its g is now final: every other route is at least as long, since costs
// are positive), and offer each neighbour g + move cost. Stop when the goal
// is expanded.

import { createSketch, type Grid, Heap, neighbours, type Options, reconstruct, type SearchEvent } from "../shared/grid.ts";

export function* search(grid: Grid, options: Options): Generator<SearchEvent, number[] | null> {
  const cells = grid.cols * grid.rows;
  const g = new Float64Array(cells).fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(cells).fill(-1);
  const expanded = new Uint8Array(cells);
  const queue = new Heap();
  g[grid.start] = 0;
  queue.push(grid.start, 0);
  yield { kind: "open", cell: grid.start };
  while (queue.size > 0) {
    const cell = queue.pop() ?? -1;
    // A cell can be queued more than once (each time it got cheaper);
    // only its first, cheapest pop counts.
    if (cell < 0 || expanded[cell]) continue;
    expanded[cell] = 1;
    yield { kind: "close", cell };
    if (cell === grid.goal) return reconstruct(cameFrom, cell);
    const here = g[cell] ?? 0;
    for (const [next, cost] of neighbours(grid, cell, options.diagonal)) {
      if (here + cost < (g[next] ?? 0) - 1e-9) {
        g[next] = here + cost;
        cameFrom[next] = cell;
        queue.push(next, here + cost);
        yield { kind: "open", cell: next };
      }
    }
  }
  return null;
}

export const { setup, draw, resize, pointer, key } = createSketch("Dijkstra", search, { heuristic: false });
