/// <reference path="../../../sdk/web/simlab.d.ts" />
// Eller's algorithm (1982): a maze one row at a time, remembering only
// which cells of the current row are already connected to each other
// (their "set"), so it can make a maze of unlimited length in constant
// memory.
//
// For each row:
// 1. cells not yet in a set get a new one of their own;
// 2. join neighbours across the row at random (only if they are in
//    different sets, or it would make a loop), merging their sets;
// 3. carve down to the next row at random, but at least once from every
//    set (or that set would be cut off forever); the cells below inherit
//    the set.
// On the last row, join every pair of neighbours still in different sets.

import { pick, sketch, type Maze, type MazeEvent } from "../shared/maze.ts";

export function* generate(maze: Maze, random: () => number): Generator<MazeEvent, void> {
  const { cols, rows } = maze;
  let sets = new Int32Array(cols).fill(-1);
  let next = 0;
  for (let y = 0; y < rows; y++) {
    yield { kind: "row", y };
    const last = y === rows - 1;
    // 1. New sets for cells that have none.
    for (let x = 0; x < cols; x++) if (sets[x]! < 0) sets[x] = next++;
    // 2. Join across.
    for (let x = 0; x + 1 < cols; x++) {
      if (sets[x] === sets[x + 1]) continue;
      if (!last && random() < 0.5) continue;
      const from = sets[x + 1]!;
      const to = sets[x]!;
      for (let k = 0; k < cols; k++) if (sets[k] === from) sets[k] = to;
      maze.carve(maze.index(x, y), maze.index(x + 1, y));
      yield { kind: "carve", a: maze.index(x, y), b: maze.index(x + 1, y) };
    }
    if (last) break;
    // 3. Down: each set's cells in random order, the first always, the
    // others half the time.
    const below = new Int32Array(cols).fill(-1);
    const members = new Map<number, number[]>();
    for (let x = 0; x < cols; x++) {
      const list = members.get(sets[x]!) ?? [];
      list.push(x);
      members.set(sets[x]!, list);
    }
    for (const [set, list] of members) {
      const first = pick(random, list.length);
      for (let i = 0; i < list.length; i++) {
        if (i !== first && random() >= 0.5) continue;
        const x = list[i]!;
        below[x] = set;
        maze.carve(maze.index(x, y), maze.index(x, y + 1));
        yield { kind: "carve", a: maze.index(x, y), b: maze.index(x, y + 1) };
      }
    }
    sets = below;
  }
}

const s = sketch(generate, "Eller");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
