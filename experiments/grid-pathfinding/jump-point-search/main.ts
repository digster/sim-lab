/// <reference path="../../../sdk/web/simlab.d.ts" />
// Jump Point Search (Harabor and Grastien, 2011) on a uniform-cost grid.
// The grid, maps, drawing and editing are in ../shared/grid.ts; this file
// is only the search.
//
// On a grid, many shortest paths are symmetric: the same moves in a
// different order. JPS explores only one of each. From a cell reached in
// direction d it does not queue every neighbour; it *jumps*: keeps moving
// in d until it reaches the goal, a wall, or a cell with a *forced
// neighbour* (an obstacle just behind it ends, so a new direction opens
// that no other shortest path could reach more cheaply). Those cells,
// jump points, are the only ones queued; the search between them is A*.
// Diagonal jumps also look straight along both of their components at
// every step. The cells passed over are reported as "scan" events.
//
// Two variants: with diagonal moves (no corner cutting, as everywhere in
// this experiment) and without (Harabor's 4-connected rules). Successor
// pruning and jumping follow PathFinding.js's JumpPointFinder variants.

import { createSketch, type Grid, Heap, neighbours, type Options, type SearchEvent, toGoal } from "../shared/grid.ts";

/** Cells from (x, y) moving by (dx, dy): which to try next (pruned). */
function successors(grid: Grid, x: number, y: number, px: number, py: number, diagonal: boolean): [number, number][] {
  const dx = Math.sign(x - px);
  const dy = Math.sign(y - py);
  const out: [number, number][] = [];
  const push = (nx: number, ny: number) => {
    if (grid.open(nx, ny)) out.push([nx, ny]);
  };
  if (diagonal) {
    if (dx !== 0 && dy !== 0) {
      push(x, y + dy);
      push(x + dx, y);
      if (grid.open(x, y + dy) && grid.open(x + dx, y)) push(x + dx, y + dy);
    } else if (dx !== 0) {
      const ahead = grid.open(x + dx, y);
      const up = grid.open(x, y + 1);
      const down = grid.open(x, y - 1);
      if (ahead) {
        push(x + dx, y);
        if (up) push(x + dx, y + 1);
        if (down) push(x + dx, y - 1);
      }
      if (up) push(x, y + 1);
      if (down) push(x, y - 1);
    } else {
      const ahead = grid.open(x, y + dy);
      const right = grid.open(x + 1, y);
      const left = grid.open(x - 1, y);
      if (ahead) {
        push(x, y + dy);
        if (right) push(x + 1, y + dy);
        if (left) push(x - 1, y + dy);
      }
      if (right) push(x + 1, y);
      if (left) push(x - 1, y);
    }
  } else if (dx !== 0) {
    push(x, y - 1);
    push(x, y + 1);
    push(x + dx, y);
  } else {
    push(x - 1, y);
    push(x + 1, y);
    push(x, y + dy);
  }
  return out;
}

/**
 * Jumps from (px, py) into (x, y) and on in the same direction. Returns the
 * jump point reached (a cell index) or -1; every cell passed is added to
 * `scanned`.
 */
function jump(grid: Grid, x: number, y: number, px: number, py: number, diagonal: boolean, scanned: number[]): number {
  const dx = x - px;
  const dy = y - py;
  for (;;) {
    if (!grid.open(x, y)) return -1;
    const here = grid.index(x, y);
    scanned.push(here);
    if (here === grid.goal) return here;
    if (dx !== 0 && dy !== 0) {
      // A diagonal step is a jump point if a straight jump from it finds one.
      if (jump(grid, x + dx, y, x, y, diagonal, scanned) >= 0 || jump(grid, x, y + dy, x, y, diagonal, scanned) >= 0) {
        return here;
      }
      // No corner cutting: both cells beside the next diagonal step must be open.
      if (!(grid.open(x + dx, y) && grid.open(x, y + dy))) return -1;
    } else if (dx !== 0) {
      // Horizontal: a forced neighbour above or below.
      if ((grid.open(x, y - 1) && !grid.open(x - dx, y - 1)) || (grid.open(x, y + 1) && !grid.open(x - dx, y + 1))) {
        return here;
      }
    } else {
      if ((grid.open(x - 1, y) && !grid.open(x - 1, y - dy)) || (grid.open(x + 1, y) && !grid.open(x + 1, y - dy))) {
        return here;
      }
      // Without diagonals, a vertical jump also looks sideways.
      if (!diagonal && (jump(grid, x + 1, y, x, y, diagonal, scanned) >= 0 || jump(grid, x - 1, y, x, y, diagonal, scanned) >= 0)) {
        return here;
      }
    }
    x += dx;
    y += dy;
  }
}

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
    if (cell === grid.goal) {
      // The path between jump points: straight or diagonal runs.
      const points = [cell];
      let c = cell;
      while ((cameFrom[c] ?? -1) >= 0) {
        c = cameFrom[c] ?? -1;
        points.push(c);
      }
      return points.reverse();
    }
    const x = grid.x(cell);
    const y = grid.y(cell);
    const parent = cameFrom[cell] ?? -1;
    // The start has no direction: try every neighbour.
    const next =
      parent < 0
        ? neighbours(grid, cell, options.diagonal).map(([n]) => [grid.x(n), grid.y(n)] as [number, number])
        : successors(grid, x, y, grid.x(parent), grid.y(parent), options.diagonal);
    for (const [nx, ny] of next) {
      const scanned: number[] = [];
      const point = jump(grid, nx, ny, x, y, options.diagonal, scanned);
      for (const s of scanned) yield { kind: "scan", cell: s };
      if (point < 0 || expanded[point]) continue;
      // Between jump points the path is one straight or diagonal run.
      const cost = Math.hypot(grid.x(point) - x, grid.y(point) - y);
      const tentative = (g[cell] ?? 0) + cost;
      if (tentative < (g[point] ?? 0) - 1e-9) {
        g[point] = tentative;
        cameFrom[point] = cell;
        queue.push(point, tentative + toGoal(grid, options.heuristic, point), tentative);
        yield { kind: "open", cell: point };
      }
    }
  }
  return null;
}

export const { setup, draw, resize, pointer, key } = createSketch("Jump Point Search", search, { heuristic: true });
