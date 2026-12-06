/// <reference path="../../../sdk/web/simlab.d.ts" />
// Wilson's algorithm (1996): mazes chosen uniformly at random from all
// possible perfect mazes of the grid.
//
// Start with one cell in the maze. From any cell outside it, take a random
// walk until it reaches the maze, erasing any loop the walk makes (when it
// steps back onto its own path, everything since the earlier visit is
// forgotten); then carve the loop-erased path into the maze. Repeat until
// every cell is in.
//
// The first walks wander a long time before they hit the lone starting
// cell; later ones are quick. Every spanning tree of the grid comes out
// equally often (the property test checks this on a 3×3 grid, which has
// 192), so the maze has no texture of its own: unlike depth-first's long
// corridors or Prim's short spurs, it is the "average" maze.

import { pick, shuffle, sketch, type Maze, type MazeEvent } from "../shared/maze.ts";

export function* generate(maze: Maze, random: () => number): Generator<MazeEvent, void> {
  const inMaze = new Uint8Array(maze.cells);
  const first = pick(random, maze.cells);
  inMaze[first] = 1;
  yield { kind: "add", cell: first };
  // Where each cell sits in the current walk (−1: not in it).
  const onPath = new Int32Array(maze.cells).fill(-1);
  const order = shuffle(random, Array.from({ length: maze.cells }, (_, i) => i));
  for (const begin of order) {
    if (inMaze[begin]) continue;
    const path = [begin];
    onPath[begin] = 0;
    let cell = begin;
    while (!inMaze[cell]) {
      const options = maze.neighbours(cell);
      const next = options[pick(random, options.length)]!;
      const seen = onPath[next]!;
      if (seen >= 0) {
        // A loop: forget the walk back to the earlier visit.
        for (let i = seen + 1; i < path.length; i++) onPath[path[i]!] = -1;
        path.length = seen + 1;
      } else {
        onPath[next] = path.length;
        path.push(next);
      }
      cell = next;
      yield { kind: "walk", path };
    }
    // The walk reached the maze: carve it in.
    for (let i = 0; i + 1 < path.length; i++) {
      maze.carve(path[i]!, path[i + 1]!);
      inMaze[path[i]!] = 1;
      yield { kind: "carve", a: path[i]!, b: path[i + 1]! };
    }
    for (const c of path) onPath[c] = -1;
    yield { kind: "walk", path: [] };
  }
}

const s = sketch(generate, "Wilson");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
