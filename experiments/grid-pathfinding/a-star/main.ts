/// <reference path="../../../sdk/web/simlab.d.ts" />
// A* (Hart, Nilsson and Raphael, 1968) on a grid. The grid, maps, drawing
// and editing are in ../shared/grid.ts; this file is only the search.
//
// As Dijkstra, but the queue is ordered by f = g + h: the distance travelled
// plus an estimate h of the distance left. If h never overestimates
// (admissible: Octile with diagonal moves, Manhattan without), the first
// time the goal comes out of the queue its path is a shortest one. Ties in
// f go to the larger g (the cell further along), which keeps A* from
// spreading across open areas where many cells share the same f.

import {
  createSketch,
  type Grid,
  Heap,
  neighbours,
  type Options,
  reconstruct,
  type SearchEvent,
  toGoal,
} from "../shared/grid.ts";

export function* search(grid: Grid, options: Options): Generator<SearchEvent, number[] | null> {
  const cells = grid.cols * grid.rows;
  const g = new Float64Array(cells).fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(cells).fill(-1);
  const expanded = new Uint8Array(cells);
  const queue = new Heap();
  g[grid.start] = 0;
  queue.push(grid.start, toGoal(grid, options.heuristic, grid.start), 0);
  yield { kind: "open", cell: grid.start };
  while (queue.size > 0) {
    const cell = queue.pop() ?? -1;
    if (cell < 0 || expanded[cell]) continue;
    expanded[cell] = 1;
    yield { kind: "close", cell };
    if (cell === grid.goal) return reconstruct(cameFrom, cell);
    const here = g[cell] ?? 0;
    for (const [next, cost] of neighbours(grid, cell, options.diagonal)) {
      const tentative = here + cost;
      if (tentative < (g[next] ?? 0) - 1e-9) {
        g[next] = tentative;
        cameFrom[next] = cell;
        queue.push(next, tentative + toGoal(grid, options.heuristic, next), tentative);
        yield { kind: "open", cell: next };
      }
    }
  }
  return null;
}

export const { setup, draw, resize, pointer, key } = createSketch("A*", search, { heuristic: true });
