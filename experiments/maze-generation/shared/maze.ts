/// <reference path="../../../sdk/web/simlab.d.ts" />
// What the six maze generators share: the maze (a grid of cells and the
// passages between neighbours), a seeded random number generator, the
// measurements that tell mazes apart, and the sketch that animates a
// generator and draws the result.
//
// A generator is a function* that carves passages (or, for recursive
// division, builds walls) in a Maze and yields an event for every change,
// so the sketch can replay it a few events a frame. All six make perfect
// mazes: exactly one path between any two cells (a spanning tree of the
// grid), which the property test checks.

// ------------------------------------------------------------------- maze

export class Maze {
  readonly cols: number;
  readonly rows: number;
  /** 1 where cell (x, y) has a passage to (x + 1, y). */
  readonly east: Uint8Array;
  /** 1 where cell (x, y) has a passage to (x, y + 1). */
  readonly south: Uint8Array;

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.east = new Uint8Array(cols * rows);
    this.south = new Uint8Array(cols * rows);
  }

  get cells(): number {
    return this.cols * this.rows;
  }

  index(x: number, y: number): number {
    return x + y * this.cols;
  }

  x(cell: number): number {
    return cell % this.cols;
  }

  y(cell: number): number {
    return Math.floor(cell / this.cols);
  }

  /** The grid neighbours of a cell (2 to 4), passage or not. */
  neighbours(cell: number): number[] {
    const x = this.x(cell);
    const y = this.y(cell);
    const out: number[] = [];
    if (y > 0) out.push(cell - this.cols);
    if (x < this.cols - 1) out.push(cell + 1);
    if (y < this.rows - 1) out.push(cell + this.cols);
    if (x > 0) out.push(cell - 1);
    return out;
  }

  /** Sets the passage between neighbouring cells a and b (1 open, 0 wall).
   * Side by side or one above the other is told by the row, not by the
   * indices' difference: in a one-column maze the cell below is also
   * index + 1. */
  set(a: number, b: number, open: 0 | 1): void {
    const lo = Math.min(a, b);
    if (this.y(a) === this.y(b)) this.east[lo] = open;
    else this.south[lo] = open;
  }

  carve(a: number, b: number): void {
    this.set(a, b, 1);
  }

  isOpen(a: number, b: number): boolean {
    const lo = Math.min(a, b);
    return this.y(a) === this.y(b) ? this.east[lo] === 1 : this.south[lo] === 1;
  }

  /** The neighbours a cell has passages to. */
  exits(cell: number): number[] {
    return this.neighbours(cell).filter((n) => this.isOpen(cell, n));
  }

  /** Opens every passage (recursive division starts from an empty room). */
  openAll(): void {
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const c = this.index(x, y);
        if (x < this.cols - 1) this.east[c] = 1;
        if (y < this.rows - 1) this.south[c] = 1;
      }
    }
  }

  /** How many passages there are. */
  passages(): number {
    let n = 0;
    for (let c = 0; c < this.cells; c++) n += this.east[c]! + this.south[c]!;
    return n;
  }
}

// ----------------------------------------------------------------- events

/** What a generator reports, one change at a time. */
export type MazeEvent =
  | { kind: "carve"; a: number; b: number }
  | { kind: "wall"; a: number; b: number }
  /** The cell the algorithm is working at (drawn highlighted). */
  | { kind: "current"; cell: number }
  /** A cell joins the maze (drawn as floor), or the frontier (Prim). */
  | { kind: "add"; cell: number }
  | { kind: "frontier"; cell: number }
  /** Wilson's random walk: the cells of the walk so far (loop-erased). */
  | { kind: "walk"; path: readonly number[] }
  /** Eller: the row being worked on. */
  | { kind: "row"; y: number }
  /** Recursive division: every passage open, every cell in (an empty room). */
  | { kind: "open" };

export type Generator = (maze: Maze, random: () => number) => globalThis.Generator<MazeEvent, void>;

/** A small seeded random number generator (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random integer in 0..n − 1. */
export function pick(random: () => number, n: number): number {
  return Math.floor(random() * n);
}

/** Shuffles in place (Fisher-Yates). */
export function shuffle<T>(random: () => number, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = pick(random, i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** Runs a generator to the end without drawing. */
export function build(generate: Generator, cols: number, rows: number, seed: number): Maze {
  const maze = new Maze(cols, rows);
  const it = generate(maze, random(seed));
  while (!it.next().done) {
    /* run it out */
  }
  return maze;
}

// ----------------------------------------------------------- measurements

/** Distance of every cell from `start` along passages (−1: unreachable). */
export function distances(maze: Maze, start: number): Int32Array {
  const d = new Int32Array(maze.cells).fill(-1);
  const queue = new Int32Array(maze.cells);
  let head = 0;
  let tail = 0;
  d[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const c = queue[head++]!;
    for (const n of maze.exits(c)) {
      if (d[n] === -1) {
        d[n] = d[c]! + 1;
        queue[tail++] = n;
      }
    }
  }
  return d;
}

/** The path from the top-left cell to the bottom-right one. */
export function solution(maze: Maze): number[] {
  const goal = maze.cells - 1;
  const d = distances(maze, 0);
  if (d[goal]! < 0) return [];
  const path = [goal];
  let c = goal;
  while (c !== 0) {
    c = maze.exits(c).find((n) => d[n] === d[c]! - 1)!;
    path.push(c);
  }
  return path.reverse();
}

/** What gives a maze its character (Buck, "Mazes for Programmers"). */
export interface Texture {
  /** Share of cells with a single exit. */
  deadEnds: number;
  /** Share of corridor cells (two exits) where the corridor goes straight. */
  straight: number;
  /** The solution's length, as a share of all cells. */
  solution: number;
}

export function texture(maze: Maze): Texture {
  let dead = 0;
  let corridors = 0;
  let straight = 0;
  for (let c = 0; c < maze.cells; c++) {
    const exits = maze.exits(c);
    if (exits.length === 1) dead++;
    if (exits.length === 2) {
      corridors++;
      // Opposite exits differ by 2 (left/right) or 2·cols (up/down).
      const gap = Math.abs(exits[0]! - exits[1]!);
      if (gap === 2 || gap === 2 * maze.cols) straight++;
    }
  }
  return {
    deadEnds: dead / maze.cells,
    straight: corridors ? straight / corridors : 0,
    solution: solution(maze).length / maze.cells,
  };
}

// ----------------------------------------------------------------- sketch

/**
 * The sketch: a maze sized to the pane, built `speed` events a frame;
 * when done, coloured by distance from the entrance (top left), with the
 * solution to the exit (bottom right) drawn over it. Click for a new maze.
 *
 * Drawn as a block maze: every cell, every passage between cells and every
 * wall is one tile of a small image, scaled up without smoothing, so it is
 * crisp at any size (and needs no canvas strokes, which are slow in the
 * app's WebKit).
 */
export function sketch(generate: Generator, name: string): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
} {
  let maze: Maze;
  let it: globalThis.Generator<MazeEvent, void>;
  let done = false;
  let built = "";
  let clicks = 0;
  let inMaze = new Uint8Array(0);
  let frontier = new Uint8Array(0);
  let current = -1;
  let walk: readonly number[] = [];
  let row = -1;
  let dist: Int32Array = new Int32Array(0);
  let path: number[] = [];
  let report = "";
  let tiles: OffscreenCanvas;
  let tilesCtx: OffscreenCanvasRenderingContext2D;
  let image: ImageData;
  let started = 0;
  /** Whether anything drawn has changed since the last paint: a finished
   * maze is not redrawn every frame (scaling the tiles onto a Retina pane
   * costs WebKit several milliseconds). */
  let dirty = true;
  let showing = true;

  function start(lab: Lab): void {
    const cols = Math.max(2, Math.round(Number(lab.params.cells ?? 40)));
    // As many rows as fit the pane's shape with square cells.
    const rows = Math.max(2, Math.round((cols * lab.height) / Math.max(lab.width, 1)));
    maze = new Maze(cols, rows);
    it = generate(maze, random(Number(lab.params.seed ?? 1) + clicks * 7919));
    done = false;
    inMaze = new Uint8Array(maze.cells);
    frontier = new Uint8Array(maze.cells);
    current = -1;
    walk = [];
    row = -1;
    path = [];
    report = "";
    tiles = new OffscreenCanvas(2 * cols + 1, 2 * rows + 1);
    tilesCtx = tiles.getContext("2d")!;
    image = tilesCtx.createImageData(2 * cols + 1, 2 * rows + 1);
    started = performance.now();
    dirty = true;
  }

  function apply(e: MazeEvent): void {
    switch (e.kind) {
      case "carve":
        maze.carve(e.a, e.b);
        inMaze[e.a] = 1;
        inMaze[e.b] = 1;
        frontier[e.a] = 0;
        frontier[e.b] = 0;
        break;
      case "wall":
        maze.set(e.a, e.b, 0);
        break;
      case "add":
        inMaze[e.cell] = 1;
        frontier[e.cell] = 0;
        break;
      case "frontier":
        frontier[e.cell] = 1;
        break;
      case "current":
        current = e.cell;
        break;
      case "walk":
        walk = e.path;
        break;
      case "row":
        row = e.y;
        break;
      case "open":
        maze.openAll();
        inMaze.fill(1);
        break;
    }
  }

  function finish(): void {
    done = true;
    current = -1;
    walk = [];
    row = -1;
    inMaze.fill(1);
    frontier.fill(0);
    dist = distances(maze, 0);
    path = solution(maze);
    const t = texture(maze);
    report =
      `${maze.cols}×${maze.rows}: dead ends ${(t.deadEnds * 100).toFixed(1)}%, ` +
      `corridors straight ${(t.straight * 100).toFixed(0)}%, solution ${(t.solution * 100).toFixed(1)}% of the cells`;
    console.log(`${name}: ${report}, generated in ${((performance.now() - started) / 1000).toFixed(1)} s on screen`);
  }

  /** The colour of a cell's floor. */
  function floor(c: number, max: number): [number, number, number] {
    if (done && max > 0) {
      // Distance from the entrance: near blue-green to far magenta.
      const t = Math.max(0, dist[c]!) / max;
      return [60 + 170 * t, 120 + 40 * Math.sin(Math.PI * t), 200 - 90 * t];
    }
    if (c === current) return [255, 120, 80];
    if (row >= 0 && maze.y(c) === row) return inMaze[c] ? [240, 214, 150] : [120, 100, 70];
    if (inMaze[c]) return [226, 222, 212];
    if (frontier[c]) return [90, 140, 220];
    return [40, 44, 54];
  }

  function paint(lab: Lab): void {
    const W = 2 * maze.cols + 1;
    const H = 2 * maze.rows + 1;
    const data = image.data;
    const wall: [number, number, number] = [18, 20, 26];
    const set = (tx: number, ty: number, c: readonly [number, number, number]): void => {
      const o = (ty * W + tx) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    };
    for (let i = 0; i < W * H; i++) {
      data[i * 4] = wall[0];
      data[i * 4 + 1] = wall[1];
      data[i * 4 + 2] = wall[2];
      data[i * 4 + 3] = 255;
    }
    let max = 0;
    if (done) for (const d of dist) max = Math.max(max, d);
    const mix = (a: readonly number[], b: readonly number[]): [number, number, number] => [
      (a[0]! + b[0]!) / 2,
      (a[1]! + b[1]!) / 2,
      (a[2]! + b[2]!) / 2,
    ];
    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        const c = maze.index(x, y);
        const here = floor(c, max);
        set(2 * x + 1, 2 * y + 1, here);
        // A passage takes the colour between its two cells; a corner post
        // disappears when all four passages around it are open (open floor
        // in recursive division's empty room).
        if (x < maze.cols - 1 && maze.east[c]) set(2 * x + 2, 2 * y + 1, mix(here, floor(c + 1, max)));
        if (y < maze.rows - 1 && maze.south[c]) set(2 * x + 1, 2 * y + 2, mix(here, floor(c + maze.cols, max)));
        if (x < maze.cols - 1 && y < maze.rows - 1 && maze.east[c] && maze.south[c] && maze.east[c + maze.cols] && maze.south[c + 1]) {
          set(2 * x + 2, 2 * y + 2, here);
        }
      }
    }
    // Wilson's walk, and the solution, over the floor.
    const trace = (cells: readonly number[], colour: [number, number, number]): void => {
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i]!;
        set(2 * maze.x(c) + 1, 2 * maze.y(c) + 1, colour);
        const n = cells[i + 1];
        if (n !== undefined) set(maze.x(c) + maze.x(n) + 1, maze.y(c) + maze.y(n) + 1, colour);
      }
    };
    trace(walk, [255, 150, 60]);
    if (done && lab.params.solution) trace(path, [255, 236, 140]);
    // The entrance and exit.
    set(0, 1, done ? floor(0, max) : [226, 222, 212]);
    set(W - 1, H - 2, done ? floor(maze.cells - 1, max) : [226, 222, 212]);
    tilesCtx.putImageData(image, 0, 0);

    // Scale the tiles onto the pane, whole pixels per tile, centred.
    const ctx = lab.ctx;
    const s = Math.max(1, Math.floor(Math.min(lab.width / W, lab.height / (H + 2))));
    const ox = Math.floor((lab.width - W * s) / 2);
    const oy = Math.floor((lab.height - H * s) / 2);
    ctx.fillStyle = "#0e1014";
    ctx.fillRect(0, 0, lab.width, lab.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiles, ox, oy, W * s, H * s);
    if (report) {
      const pr = lab.pixelRatio;
      ctx.fillStyle = "rgba(210, 214, 222, 0.9)";
      ctx.font = `${Math.round(12 * pr)}px -apple-system, system-ui, sans-serif`;
      ctx.fillText(report, ox, Math.min(lab.height - 6 * pr, oy + H * s + 16 * pr));
    }
  }

  return {
    setup(lab: Lab): void {
      start(lab);
      built = JSON.stringify([lab.params.cells, lab.params.seed, clicks, lab.width, lab.height]);
    },
    draw(lab: Lab): void {
      const key = JSON.stringify([lab.params.cells, lab.params.seed, clicks, lab.width, lab.height]);
      if (key !== built) {
        built = key;
        start(lab);
      }
      if (Boolean(lab.params.solution) !== showing) {
        showing = Boolean(lab.params.solution);
        dirty = true;
      }
      if (!done) {
        dirty = true;
        const speed = Number(lab.params.speed ?? 30);
        // The fastest setting finishes at once.
        const budget = speed >= 5000 ? Infinity : speed;
        for (let n = 0; n < budget; n++) {
          const next = it.next();
          if (next.done) {
            finish();
            break;
          }
          apply(next.value);
        }
      }
      if (dirty) {
        paint(lab);
        dirty = false;
      }
    },
    pointer(event: LabPointerEvent): void {
      if (event.kind === "down") clicks++;
    },
  };
}
