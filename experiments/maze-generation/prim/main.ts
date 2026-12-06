/// <reference path="../../../sdk/web/simlab.d.ts" />
// Randomised Prim's algorithm: grow the maze outwards from one cell. The
// frontier is every cell next to the maze but not in it; take a random
// frontier cell, join it to a random neighbour already in the maze, and
// add its own outside neighbours to the frontier.
//
// (Prim's algorithm proper builds a minimum spanning tree from random
// edge weights; picking frontier cells at random is the simplified form
// usually used for mazes.) Growth happens all around the edge at once, so
// the maze has many short dead ends and a direct-looking solution.

import { pick, sketch, type Maze, type MazeEvent } from "../shared/maze.ts";

export function* generate(maze: Maze, random: () => number): Generator<MazeEvent, void> {
  const inMaze = new Uint8Array(maze.cells);
  const onFrontier = new Uint8Array(maze.cells);
  const frontier: number[] = [];
  const add = function* (cell: number): Generator<MazeEvent, void> {
    inMaze[cell] = 1;
    for (const n of maze.neighbours(cell)) {
      if (!inMaze[n] && !onFrontier[n]) {
        onFrontier[n] = 1;
        frontier.push(n);
        yield { kind: "frontier", cell: n };
      }
    }
  };
  const first = pick(random, maze.cells);
  yield { kind: "add", cell: first };
  yield* add(first);
  while (frontier.length > 0) {
    // Take a random frontier cell (swap it to the end, then pop).
    const i = pick(random, frontier.length);
    [frontier[i], frontier[frontier.length - 1]] = [frontier[frontier.length - 1]!, frontier[i]!];
    const cell = frontier.pop()!;
    const inside = maze.neighbours(cell).filter((n) => inMaze[n]);
    const into = inside[pick(random, inside.length)]!;
    maze.carve(cell, into);
    yield { kind: "carve", a: cell, b: into };
    yield* add(cell);
  }
}

const s = sketch(generate, "Prim");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
