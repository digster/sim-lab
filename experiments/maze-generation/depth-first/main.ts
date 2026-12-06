/// <reference path="../../../sdk/web/simlab.d.ts" />
// Depth-first search (the "recursive backtracker"): walk from a random
// cell, always to a random neighbour not yet in the maze, carving as you
// go; when every neighbour is taken, back up along the way you came until
// one is free. Done when it has backed all the way to the start.
//
// It runs as far as it can before turning back, so the maze has long,
// winding corridors and few dead ends, and the solution wanders through a
// large share of the cells. The stack can hold every cell (memory grows
// with the maze).

import { pick, sketch, type Maze, type MazeEvent } from "../shared/maze.ts";

export function* generate(maze: Maze, random: () => number): Generator<MazeEvent, void> {
  const visited = new Uint8Array(maze.cells);
  const first = pick(random, maze.cells);
  const stack = [first];
  visited[first] = 1;
  yield { kind: "add", cell: first };
  while (stack.length > 0) {
    const cell = stack[stack.length - 1]!;
    yield { kind: "current", cell };
    const free = maze.neighbours(cell).filter((n) => !visited[n]);
    if (free.length === 0) {
      stack.pop();
      continue;
    }
    const next = free[pick(random, free.length)]!;
    maze.carve(cell, next);
    visited[next] = 1;
    stack.push(next);
    yield { kind: "carve", a: cell, b: next };
  }
}

const s = sketch(generate, "Depth-first");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
