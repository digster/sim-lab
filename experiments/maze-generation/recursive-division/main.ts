/// <reference path="../../../sdk/web/simlab.d.ts" />
// Recursive division: the only one here that builds walls instead of
// carving passages. Start with an empty room; divide it in two with a wall
// that has one gap in it; divide each half the same way, and so on until
// every room is one cell wide.
//
// The wall runs across the room's shorter way (or either way, at random,
// for a square room), which keeps rooms from growing long and thin. Each
// division splits a room into two connected by exactly one gap, so the
// result is still a perfect maze, but with a strong texture: long straight
// walls, boxy regions, and a solution you can sometimes see at a glance.

import { pick, sketch, type Maze, type MazeEvent } from "../shared/maze.ts";

export function* generate(maze: Maze, random: () => number): Generator<MazeEvent, void> {
  maze.openAll();
  yield { kind: "open" };
  // Rooms still to divide: x, y, width, height (in cells).
  const rooms: [number, number, number, number][] = [[0, 0, maze.cols, maze.rows]];
  while (rooms.length > 0) {
    const [x, y, w, h] = rooms.pop()!;
    if (w < 2 || h < 2) continue;
    const across = w < h || (w === h && random() < 0.5); // a horizontal wall
    if (across) {
      // Between rows wy and wy + 1, with a gap at column gx.
      const wy = y + pick(random, h - 1);
      const gx = x + pick(random, w);
      for (let cx = x; cx < x + w; cx++) {
        if (cx === gx) continue;
        const a = maze.index(cx, wy);
        maze.set(a, a + maze.cols, 0);
        yield { kind: "wall", a, b: a + maze.cols };
      }
      rooms.push([x, wy + 1, w, y + h - wy - 1], [x, y, w, wy - y + 1]);
    } else {
      // Between columns wx and wx + 1, with a gap at row gy.
      const wx = x + pick(random, w - 1);
      const gy = y + pick(random, h);
      for (let cy = y; cy < y + h; cy++) {
        if (cy === gy) continue;
        const a = maze.index(wx, cy);
        maze.set(a, a + 1, 0);
        yield { kind: "wall", a, b: a + 1 };
      }
      rooms.push([wx + 1, y, x + w - wx - 1, h], [x, y, wx - x + 1, h]);
    }
  }
}

const s = sketch(generate, "Recursive division");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
