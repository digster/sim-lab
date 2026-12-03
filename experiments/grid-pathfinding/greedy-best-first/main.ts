/// <reference path="../../../sdk/web/simlab.d.ts" />
// Greedy best-first search on a grid. The grid, maps, drawing and editing
// are in ../shared/grid.ts; this file is only the search.
//
// The queue is ordered by h alone, the estimated distance to the goal: the
// search always continues from whichever cell looks closest to the goal,
// ignoring how far it has come. Each cell is queued once, when first
// reached; its parent is whoever reached it first. Fast in the open, but
// it walks into dead ends and does not find shortest paths.

import { createSketch, type Grid, Heap, neighbours, type Options, reconstruct, type SearchEvent, toGoal } from "../shared/grid.ts";

export function* search(grid: Grid, options: Options): Generator<SearchEvent, number[] | null> {
  const cells = grid.cols * grid.rows;
  const cameFrom = new Int32Array(cells).fill(-1);
  const seen = new Uint8Array(cells);
  const queue = new Heap();
  seen[grid.start] = 1;
  queue.push(grid.start, toGoal(grid, options.heuristic, grid.start));
  yield { kind: "open", cell: grid.start };
  while (queue.size > 0) {
    const cell = queue.pop() ?? -1;
    if (cell < 0) break;
    yield { kind: "close", cell };
    if (cell === grid.goal) return reconstruct(cameFrom, cell);
    for (const [next] of neighbours(grid, cell, options.diagonal)) {
      if (seen[next]) continue;
      seen[next] = 1;
      cameFrom[next] = cell;
      queue.push(next, toGoal(grid, options.heuristic, next));
      yield { kind: "open", cell: next };
    }
  }
  return null;
}

export const { setup, draw, resize, pointer, key } = createSketch("Greedy best-first", search, { heuristic: true });
