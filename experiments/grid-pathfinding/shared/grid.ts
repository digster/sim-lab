/// <reference path="../../../sdk/web/simlab.d.ts" />
// What the four pathfinding sketches share: the grid and its maps, moves and
// heuristics, a priority queue, and the sketch itself (drawing, editing,
// animation). Each algorithm's main.ts only defines its search, as a
// generator that yields every cell it opens or closes, and returns the path.
// Listed in each manifest as "../shared/grid.ts".

// ------------------------------------------------------------------- grid

/** A rectangular grid of cells; a cell is its index, x + y · cols. */
export class Grid {
  readonly cols: number;
  readonly rows: number;
  /** 1 for a wall. */
  walls: Uint8Array;
  start: number;
  goal: number;

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.walls = new Uint8Array(cols * rows);
    this.start = this.index(Math.floor(cols * 0.1), Math.floor(rows / 2));
    this.goal = this.index(Math.floor(cols * 0.9), Math.floor(rows / 2));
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

  /** Inside the grid and not a wall. */
  open(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows && this.walls[this.index(x, y)] === 0;
  }
}

// ------------------------------------------------------------------ moves

export const SQRT2 = Math.SQRT2;

/** Search settings every algorithm receives. */
export interface Options {
  /** Eight directions (diagonals cost √2) or four. */
  diagonal: boolean;
  heuristic: Heuristic;
}

/**
 * The cells reachable in one move from `cell`, with their costs. Diagonal
 * moves may not cut corners: both cells beside the diagonal must be open.
 */
export function neighbours(grid: Grid, cell: number, diagonal: boolean): [number, number][] {
  const x = grid.x(cell);
  const y = grid.y(cell);
  const out: [number, number][] = [];
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    if (grid.open(x + dx, y + dy)) out.push([grid.index(x + dx, y + dy), 1]);
  }
  if (diagonal) {
    for (const [dx, dy] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      if (grid.open(x + dx, y + dy) && grid.open(x + dx, y) && grid.open(x, y + dy)) {
        out.push([grid.index(x + dx, y + dy), SQRT2]);
      }
    }
  }
  return out;
}

// -------------------------------------------------------------- heuristics

export type Heuristic = "Octile" | "Manhattan" | "Euclidean" | "Zero";

/**
 * An estimate of the cost from (dx, dy) away. Octile is exact on an empty
 * 8-connected grid, Manhattan on an empty 4-connected one; both never
 * overestimate there (admissible), so A* stays optimal. Manhattan on an
 * 8-connected grid overestimates: faster, no longer optimal.
 */
export function estimate(h: Heuristic, dx: number, dy: number): number {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  switch (h) {
    case "Octile":
      return Math.max(ax, ay) + (SQRT2 - 1) * Math.min(ax, ay);
    case "Manhattan":
      return ax + ay;
    case "Euclidean":
      return Math.hypot(ax, ay);
    default:
      return 0;
  }
}

/** The heuristic from `cell` to the grid's goal. */
export function toGoal(grid: Grid, h: Heuristic, cell: number): number {
  return estimate(h, grid.x(cell) - grid.x(grid.goal), grid.y(cell) - grid.y(grid.goal));
}

// ---------------------------------------------------------- priority queue

/**
 * A binary min-heap of cells by priority. Ties go to the larger
 * `tiebreak` (A* uses g, preferring cells further along). There is no
 * decrease-key: a cell found again more cheaply is pushed again, and the
 * stale entry is skipped when it comes out.
 */
export class Heap {
  private cells: number[] = [];
  private keys: number[] = [];
  private ties: number[] = [];

  get size(): number {
    return this.cells.length;
  }

  private less(a: number, b: number): boolean {
    const ka = this.keys[a] ?? 0;
    const kb = this.keys[b] ?? 0;
    return ka < kb - 1e-9 || (Math.abs(ka - kb) <= 1e-9 && (this.ties[a] ?? 0) > (this.ties[b] ?? 0));
  }

  private swap(a: number, b: number): void {
    for (const list of [this.cells, this.keys, this.ties]) {
      const t = list[a] ?? 0;
      list[a] = list[b] ?? 0;
      list[b] = t;
    }
  }

  push(cell: number, key: number, tiebreak = 0): void {
    this.cells.push(cell);
    this.keys.push(key);
    this.ties.push(tiebreak);
    let i = this.cells.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number | undefined {
    const n = this.cells.length;
    if (n === 0) return undefined;
    this.swap(0, n - 1);
    const top = this.cells.pop();
    this.keys.pop();
    this.ties.pop();
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let best = i;
      if (l < this.cells.length && this.less(l, best)) best = l;
      if (r < this.cells.length && this.less(r, best)) best = r;
      if (best === i) break;
      this.swap(i, best);
      i = best;
    }
    return top;
  }
}

// ----------------------------------------------------------------- search

/**
 * What a search reports as it goes: a cell added to the frontier (open),
 * expanded (close), or only looked at on the way (scan: Jump Point Search's
 * jumps pass over cells without queueing them).
 */
export interface SearchEvent {
  kind: "open" | "close" | "scan";
  cell: number;
}

/** A search: yields events, returns the path (cells from start to goal) or null. */
export type Search = (grid: Grid, options: Options) => Generator<SearchEvent, number[] | null>;

/** The path to `goal` by following `cameFrom` back to the start. */
export function reconstruct(cameFrom: Int32Array, goal: number): number[] {
  const path = [goal];
  let cell = goal;
  while ((cameFrom[cell] ?? -1) >= 0) {
    cell = cameFrom[cell] ?? -1;
    path.push(cell);
  }
  return path.reverse();
}

/** A path's length in move costs (1 straight, √2 diagonal). */
export function pathCost(grid: Grid, path: number[]): number {
  let cost = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1] ?? 0;
    const b = path[i] ?? 0;
    cost += Math.hypot(grid.x(a) - grid.x(b), grid.y(a) - grid.y(b));
  }
  return cost;
}

// ------------------------------------------------------------------- maps

/** A small seeded random number generator (mulberry32), so maps repeat. */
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

export type MapKind = "Scattered blocks" | "Random walls" | "Maze" | "Rooms" | "Empty";

/** Walls for a map of the given kind; the same seed gives the same map. */
export function generate(grid: Grid, kind: MapKind, seed: number): void {
  const rand = random(seed);
  const { cols, rows } = grid;
  const walls = grid.walls;
  walls.fill(0);
  const set = (x: number, y: number, v: number) => {
    if (x >= 0 && y >= 0 && x < cols && y < rows) walls[grid.index(x, y)] = v;
  };
  if (kind === "Random walls") {
    for (let i = 0; i < walls.length; i++) walls[i] = rand() < 0.3 ? 1 : 0;
  } else if (kind === "Scattered blocks") {
    const count = Math.floor((cols * rows) / 60);
    for (let i = 0; i < count; i++) {
      const w = 1 + Math.floor(rand() * 5);
      const h = 1 + Math.floor(rand() * 5);
      const x0 = Math.floor(rand() * cols);
      const y0 = Math.floor(rand() * rows);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, 1);
    }
  } else if (kind === "Maze") {
    // A recursive-backtracker maze on the odd cells: a spanning tree, so
    // there is exactly one route between any two open cells.
    walls.fill(1);
    const stack: [number, number][] = [[1, 1]];
    set(1, 1, 0);
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (!top) break;
      const [x, y] = top;
      const options = (
        [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ] as const
      ).filter(([dx, dy]) => x + dx > 0 && y + dy > 0 && x + dx < cols - 1 && y + dy < rows - 1 && walls[grid.index(x + dx, y + dy)] === 1);
      if (options.length === 0) {
        stack.pop();
        continue;
      }
      const [dx, dy] = options[Math.floor(rand() * options.length)] ?? [2, 0];
      set(x + dx / 2, y + dy / 2, 0);
      set(x + dx, y + dy, 0);
      stack.push([x + dx, y + dy]);
    }
  } else if (kind === "Rooms") {
    // Walls every few cells both ways, each with a door or two.
    const step = 8;
    for (let x = step; x < cols - 1; x += step) for (let y = 0; y < rows; y++) set(x, y, 1);
    for (let y = step; y < rows - 1; y += step) for (let x = 0; x < cols; x++) set(x, y, 1);
    for (let x = step; x < cols - 1; x += step) {
      for (let y = 0; y < rows; y += step) {
        if (rand() < 0.85) set(x, y + 1 + Math.floor(rand() * (step - 1)), 0);
      }
    }
    for (let y = step; y < rows - 1; y += step) {
      for (let x = 0; x < cols; x += step) {
        if (rand() < 0.85) set(x + 1 + Math.floor(rand() * (step - 1)), y, 0);
      }
    }
  }
  // Start and goal: on open cells (in a maze, odd ones), cleared if needed.
  const sx = Math.max(1, Math.floor(cols * 0.08)) | 1;
  const gx = Math.min(cols - 2, Math.floor(cols * 0.92)) | 1;
  const my = Math.floor(rows / 2) | 1;
  grid.start = grid.index(Math.min(sx, cols - 2), Math.min(my, rows - 2));
  grid.goal = grid.index(Math.min(gx, cols - 2), Math.min(my, rows - 2));
  walls[grid.start] = 0;
  walls[grid.goal] = 0;
}

// ----------------------------------------------------------------- sketch

/** What a sketch module exports (see docs/web-runtime.md). */
export interface Sketch {
  setup(lab: Lab): void;
  draw(lab: Lab): void;
  resize(lab: Lab): void;
  pointer(event: LabPointerEvent, lab: Lab): void;
  key(event: LabKeyEvent, lab: Lab): void;
}

/** One run of a search, animated. */
interface Run {
  events: Generator<SearchEvent, number[] | null>;
  /** 0 untouched, 1 in the frontier, 2 expanded, 3 scanned. */
  state: Uint8Array;
  /** When each cell was expanded (for the colour gradient). */
  order: Int32Array;
  expanded: number;
  scanned: number;
  path: number[] | null;
  done: boolean;
}

/**
 * The whole sketch for a search: map generation, editing with the pointer,
 * animation (`speed` events per frame) and drawing. `uses` lists the
 * settings the algorithm reads, for the caption.
 */
export function createSketch(name: string, search: Search, uses: { heuristic: boolean }): Sketch {
  let grid = new Grid(2, 2);
  let run: Run | null = null;
  let cellPx = 16;
  let built = "";
  let seedOffset = 0;
  let editing: { mode: "wall" | "erase" | "start" | "goal" } | null = null;

  const options = (lab: Lab): Options => ({
    diagonal: Boolean(lab.params.diagonal),
    heuristic: String(lab.params.heuristic) as Heuristic,
  });

  const restart = (lab: Lab) => {
    const cells = grid.cols * grid.rows;
    run = {
      events: search(grid, options(lab)),
      state: new Uint8Array(cells),
      order: new Int32Array(cells).fill(-1),
      expanded: 0,
      scanned: 0,
      path: null,
      done: false,
    };
  };

  /** Rebuilds the grid when the pane, cell size, map or seed changes. */
  const rebuild = (lab: Lab, force = false) => {
    cellPx = Math.max(4, Number(lab.params.cellSize) * lab.pixelRatio);
    const cols = Math.max(8, Math.floor(lab.width / cellPx));
    const rows = Math.max(6, Math.floor(lab.height / cellPx));
    const key = `${cols}x${rows}:${String(lab.params.map)}:${Number(lab.params.seed) + seedOffset}`;
    if (key === built && !force) return;
    built = key;
    grid = new Grid(cols, rows);
    generate(grid, String(lab.params.map) as MapKind, Number(lab.params.seed) + seedOffset);
    restart(lab);
  };

  let settings = "";
  const cellAt = (lab: Lab, px: number, py: number): number | null => {
    const ox = (lab.width - grid.cols * cellPx) / 2;
    const oy = (lab.height - grid.rows * cellPx) / 2;
    const x = Math.floor((px - ox) / cellPx);
    const y = Math.floor((py - oy) / cellPx);
    return x >= 0 && y >= 0 && x < grid.cols && y < grid.rows ? grid.index(x, y) : null;
  };

  const advance = (lab: Lab) => {
    if (!run || run.done) return;
    for (let n = 0; n < Number(lab.params.speed); n++) {
      const next = run.events.next();
      if (next.done) {
        run.done = true;
        run.path = next.value;
        return;
      }
      const { kind, cell } = next.value;
      if (kind === "scan") {
        if (run.state[cell] === 0) {
          run.state[cell] = 3;
          run.scanned++;
        }
      } else if (kind === "open") {
        if (run.state[cell] === 0 || run.state[cell] === 3) run.state[cell] = 1;
      } else {
        run.state[cell] = 2;
        run.order[cell] = run.expanded++;
      }
    }
  };

  const paint = (lab: Lab) => {
    const ctx = lab.ctx;
    const ox = (lab.width - grid.cols * cellPx) / 2;
    const oy = (lab.height - grid.rows * cellPx) / 2;
    ctx.fillStyle = "#0e1117";
    ctx.fillRect(0, 0, lab.width, lab.height);
    const total = Math.max(1, run?.expanded ?? 1);
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const cell = grid.index(x, y);
        let colour = "";
        if (grid.walls[cell]) colour = "#3a3f4b";
        else if (run?.state[cell] === 2) {
          // Expanded: from deep blue (early) to teal (late).
          const t = (run.order[cell] ?? 0) / total;
          colour = `rgb(${Math.round(30 + 20 * t)},${Math.round(70 + 110 * t)},${Math.round(130 + 60 * t)})`;
        } else if (run?.state[cell] === 1) colour = "#e9b949";
        else if (run?.state[cell] === 3) colour = "#243246";
        if (colour) {
          ctx.fillStyle = colour;
          ctx.fillRect(ox + x * cellPx, oy + y * cellPx, cellPx - 1, cellPx - 1);
        }
      }
    }
    // The path, as a line through cell centres.
    const centre = (cell: number): [number, number] => [ox + (grid.x(cell) + 0.5) * cellPx, oy + (grid.y(cell) + 0.5) * cellPx];
    if (run?.path && run.path.length > 1) {
      ctx.strokeStyle = "#ff5d73";
      ctx.lineWidth = Math.max(2, cellPx * 0.3);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      run.path.forEach((cell, i) => {
        const [cx, cy] = centre(cell);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
    }
    for (const [cell, colour] of [
      [grid.start, "#4ade80"],
      [grid.goal, "#f472b6"],
    ] as const) {
      const [cx, cy] = centre(cell);
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(cx, cy, cellPx * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    // Caption: what it did.
    const pr = lab.pixelRatio;
    const status = !run
      ? ""
      : !run.done
        ? "searching…"
        : run.path
          ? `path ${pathCost(grid, run.path).toFixed(1)}`
          : "no path";
    const extra = uses.heuristic ? ` · ${String(lab.params.heuristic)}` : "";
    const scans = run?.scanned ? ` · ${run.scanned} scanned` : "";
    const text = `${name}${extra} · ${run?.expanded ?? 0} cells expanded${scans} · ${status}`;
    ctx.font = `${13 * pr}px ui-sans-serif, system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 16 * pr;
    ctx.fillStyle = "rgba(10, 12, 18, 0.82)";
    ctx.fillRect(8 * pr, 8 * pr, w, 24 * pr);
    ctx.fillStyle = "#e8eaf0";
    ctx.fillText(text, 16 * pr, 25 * pr);
  };

  return {
    setup(lab) {
      rebuild(lab, true);
      settings = JSON.stringify(options(lab));
    },
    resize(lab) {
      rebuild(lab);
    },
    draw(lab) {
      rebuild(lab);
      // A change of diagonal moves or heuristic searches again.
      const now = JSON.stringify(options(lab));
      if (now !== settings) {
        settings = now;
        restart(lab);
      }
      advance(lab);
      paint(lab);
    },
    pointer(event, lab) {
      const cell = cellAt(lab, event.x, event.y);
      if (event.kind === "down" && cell !== null) {
        editing = {
          mode:
            cell === grid.start ? "start" : cell === grid.goal ? "goal" : grid.walls[cell] ? "erase" : "wall",
        };
      }
      if ((event.kind === "down" || event.kind === "move") && editing && cell !== null) {
        if (editing.mode === "start" && !grid.walls[cell] && cell !== grid.goal) grid.start = cell;
        else if (editing.mode === "goal" && !grid.walls[cell] && cell !== grid.start) grid.goal = cell;
        else if (editing.mode === "wall" && cell !== grid.start && cell !== grid.goal) grid.walls[cell] = 1;
        else if (editing.mode === "erase") grid.walls[cell] = 0;
        else return;
        restart(lab);
      }
      if (event.kind === "up" || event.kind === "leave") editing = null;
    },
    key(event, lab) {
      if (event.kind !== "down") return;
      if (event.code === "Space") restart(lab);
      if (event.code === "KeyN") {
        // A new map (both panes of a linked comparison get the same one).
        seedOffset++;
        rebuild(lab);
      }
    },
  };
}
