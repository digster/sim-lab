/// <reference path="../../../sdk/web/simlab.d.ts" />
// Randomised Kruskal's algorithm: start with every cell walled off on its
// own, then go through all the walls between neighbours in random order,
// knocking a wall down whenever the cells on its two sides are not yet
// connected. Connectedness is tracked with a union-find structure (each
// cell points towards its region's representative), so the check is
// nearly constant time.
//
// Regions start everywhere at once and merge, so the maze has no long
// corridors, many short dead ends, and a texture much like Prim's.

import { shuffle, sketch, type Maze, type MazeEvent } from "../shared/maze.ts";

export function* generate(maze: Maze, random: () => number): Generator<MazeEvent, void> {
  const parent = new Int32Array(maze.cells).map((_, i) => i);
  const find = (c: number): number => {
    while (parent[c] !== c) {
      parent[c] = parent[parent[c]!]!; // path halving
      c = parent[c]!;
    }
    return c;
  };
  const walls: [number, number][] = [];
  for (let c = 0; c < maze.cells; c++) {
    if (maze.x(c) < maze.cols - 1) walls.push([c, c + 1]);
    if (maze.y(c) < maze.rows - 1) walls.push([c, c + maze.cols]);
  }
  shuffle(random, walls);
  for (const [a, b] of walls) {
    const ra = find(a);
    const rb = find(b);
    yield { kind: "current", cell: a };
    if (ra === rb) continue;
    parent[ra] = rb;
    maze.carve(a, b);
    yield { kind: "carve", a, b };
  }
}

const s = sketch(generate, "Kruskal");
export const setup = s.setup;
export const draw = s.draw;
export const pointer = s.pointer;
