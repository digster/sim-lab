// Ants looking for food and bringing it home, with nothing to go by but what
// they smell just in front of them.
//
// Two scents are laid. An ant that sets out marks its way, "this way home";
// one that has found food marks its way back, "this way to food". The longer
// it is since it was at the nest, or at the food, the less it lays, so each
// scent grows stronger towards what it leads to. Both evaporate and spread.

import { clamp, random } from "../shared/kit.ts";

export const W = 256;
export const H = 150;
export const NEST = { x: 128, y: 75, r: 5 };
export interface Habits {
  /** Ticks after which an ant lays a third as much. */
  dry: number;
  /** Share of the scents gone a tick, and share spread to the eight squares around. */
  fades: number;
  spreads: number;
  /** How strictly they follow what they smell, and how much they wander (radians a tick). */
  strict: number;
  wander: number;
  /** How an ant finds home: by scent, or by keeping count of its steps and turns. */
  home: "scent" | "steps";
}
const SPEED = 0.8;
/** Feelers: how far ahead, and how far to each side (radians). */
const AHEAD = 3.2;
const ASIDE = 0.6;

export class Colony {
  count: number;
  x: Float32Array;
  y: Float32Array;
  dir: Float32Array;
  /** Ticks since it was last at the nest or at food. */
  since: Float32Array;
  carrying: Uint8Array;
  toHome = new Float32Array(W * H);
  toFood = new Float32Array(W * H);
  private spare = new Float32Array(W * H);
  wall = new Uint8Array(W * H);
  /** Crumbs left on each square. */
  food = new Float32Array(W * H);
  tick = 0;
  /** Crumbs brought home, and how long each way back took, lately. */
  brought = 0;
  trip = 0;
  lost = 0;
  habits: Habits;
  private rand: () => number;

  constructor(count: number, habits: Habits, seed = 1) {
    this.count = count;
    this.habits = habits;
    this.rand = random(seed);
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.dir = new Float32Array(count);
    this.since = new Float32Array(count);
    this.carrying = new Uint8Array(count);
    for (let i = 0; i < count; i++) this.start(i);
  }
  private start(i: number): void {
    const a = this.rand() * Math.PI * 2;
    this.x[i] = NEST.x + NEST.r * 0.8 * Math.cos(a);
    this.y[i] = NEST.y + NEST.r * 0.8 * Math.sin(a);
    this.dir[i] = a;
    // They do not all leave at once.
    this.since[i] = -this.rand() * 400;
    this.carrying[i] = 0;
  }
  /** Heaps a round pile of so many crumbs a square. */
  pile(x: number, y: number, r: number, each: number): void {
    this.disc(x, y, r, (at) => {
      if (!this.wall[at]) this.food[at] = each;
    });
  }
  disc(x: number, y: number, r: number, use: (at: number) => void): void {
    for (let j = Math.max(1, Math.floor(y - r)); j <= Math.min(H - 2, y + r); j++) for (let i = Math.max(1, Math.floor(x - r)); i <= Math.min(W - 2, x + r); i++) if (Math.hypot(i + 0.5 - x, j + 0.5 - y) <= r) use(j * W + i);
  }
  shut(x: number, y: number): boolean {
    return x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || this.wall[Math.floor(y) * W + Math.floor(x)] === 1;
  }
  private smell(field: Float32Array, x: number, y: number): number {
    return this.shut(x, y) ? -1 : field[Math.floor(y) * W + Math.floor(x)]!;
  }

  step(): void {
    this.tick++;
    const { x, y, dir, since, carrying, habits: h, rand } = this;
    for (let i = 0; i < this.count; i++) {
      if (since[i]! < 0) {
        since[i]!++;
        continue;
      }
      const laden = carrying[i] === 1;
      const field = laden ? this.toHome : this.toFood;
      let d = dir[i]!;
      if (laden && h.home === "steps") {
        // It knows how far and which way home is, from every step it has taken since.
        const want = Math.atan2(NEST.y - y[i]!, NEST.x - x[i]!);
        d += clamp(Math.atan2(Math.sin(want - d), Math.cos(want - d)), -0.25, 0.25) + (rand() - 0.5) * h.wander * 2;
      } else {
        // Three sniffs: left, ahead and right. The stronger the more likely (Deneubourg's rule).
        const l = this.smell(field, x[i]! + AHEAD * Math.cos(d - ASIDE), y[i]! + AHEAD * Math.sin(d - ASIDE));
        const m = this.smell(field, x[i]! + AHEAD * Math.cos(d), y[i]! + AHEAD * Math.sin(d));
        const r = this.smell(field, x[i]! + AHEAD * Math.cos(d + ASIDE), y[i]! + AHEAD * Math.sin(d + ASIDE));
        const like = (s: number): number => (s < 0 ? 0 : (0.004 + s) ** h.strict);
        const [a, b, c] = [like(l), like(m) * 1.4, like(r)];
        const pick = rand() * (a + b + c);
        if (pick < a) d -= ASIDE * 0.6;
        else if (pick >= a + b) d += ASIDE * 0.6;
        d += (rand() - 0.5) * 2 * h.wander;
      }
      let nx = x[i]! + SPEED * Math.cos(d);
      let ny = y[i]! + SPEED * Math.sin(d);
      if (this.shut(nx, ny)) {
        // Feel along the wall: the first way that is open, near where it was going, on one side or the other.
        const side = rand() < 0.5 ? 1 : -1;
        for (let k = 1; k <= 8; k++) {
          const e = d + side * (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.55;
          nx = x[i]! + SPEED * Math.cos(e);
          ny = y[i]! + SPEED * Math.sin(e);
          if (!this.shut(nx, ny)) {
            d = e;
            break;
          }
        }
        if (this.shut(nx, ny)) [nx, ny, d] = [x[i]!, y[i]!, d + Math.PI];
      }
      x[i] = nx;
      y[i] = ny;
      dir[i] = d;
      since[i]!++;
      const at = Math.floor(ny) * W + Math.floor(nx);
      // Its mark: never less than what is there already.
      const mark = Math.exp(-since[i]! / h.dry);
      const own = laden ? this.toFood : this.toHome;
      if (mark > own[at]!) own[at] = mark;
      if (!laden && this.food[at]! > 0) {
        this.food[at]!--;
        carrying[i] = 1;
        since[i] = 0;
        dir[i] = d + Math.PI;
      } else if (Math.hypot(nx - NEST.x, ny - NEST.y) < NEST.r) {
        if (laden) {
          this.brought++;
          this.trip += (since[i]! - this.trip) * 0.02;
          carrying[i] = 0;
          dir[i] = d + Math.PI;
        }
        since[i] = 0;
      } else if (since[i]! > h.dry * 7) {
        // Quite lost: nothing left to mark with. Another takes its place.
        this.lost++;
        this.start(i);
      }
    }
    this.air(this.toHome);
    this.air(this.toFood);
  }
  /** Evaporation, and spreading into the squares around (but not into walls). */
  private air(f: Float32Array): void {
    const { spare, wall, habits: h } = this;
    const stay = 1 - h.fades;
    const s = h.spreads / 8;
    spare.set(f);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (wall[i]) {
          f[i] = 0;
          continue;
        }
        const c = spare[i]!;
        const v = c + s * (spare[i - 1]! + spare[i + 1]! + spare[i - W]! + spare[i + W]! + spare[i - W - 1]! + spare[i - W + 1]! + spare[i + W - 1]! + spare[i + W + 1]! - 8 * c);
        f[i] = v < 1e-6 ? 0 : v * stay;
      }
    }
  }
  left(): number {
    return this.food.reduce((a, b) => a + b, 0);
  }
}
/** Grounds to try them on: walls and piles. */
export const GROUNDS: Record<string, (c: Colony) => void> = {
  "Open field": (c) => {
    c.pile(44, 34, 8, 40);
    c.pile(214, 118, 8, 40);
    c.pile(206, 24, 6, 40);
  },
  "Two gaps in a wall": (c) => {
    // The upper gap is nearly on the way; the lower one a long way round.
    for (let y = 1; y < H - 1; y++) for (let x = 176; x < 181; x++) if (!(y > 40 && y < 56) && !(y > 126 && y < 142)) c.wall[y * W + x] = 1;
    c.pile(226, 75, 9, 200);
  },
  "Maze": (c) => {
    for (const [x0, y0, x1, y1] of [[40, 1, 44, 104], [80, 40, 84, 149], [170, 1, 174, 100], [208, 44, 212, 149], [84, 40, 150, 44], [110, 108, 174, 112]] as const) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) c.wall[y * W + x] = 1;
    c.pile(18, 28, 9, 200);
    c.pile(234, 122, 9, 200);
  },
};
