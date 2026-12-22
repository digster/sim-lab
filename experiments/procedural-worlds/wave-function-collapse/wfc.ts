// Wave function collapse (Maxim Gumin, 2016). Take a small picture and cut out
// every 3 × 3 patch of it. Now make a large picture of which every 3 × 3 patch
// is one of those. At first every place could be anything. Pick the place with
// the least doubt, settle it, and strike out everywhere what no longer fits.
// Repeat until all is settled, or some place has nothing left.

import { random } from "../shared/kit.ts";

export const PATCH = 3;
export interface Sample {
  w: number;
  h: number;
  /** A colour's number for each square. */
  at: number[];
  /** Whether the sample goes on over its edges, and whether patches may be turned and mirrored. */
  loops: boolean;
  turns: number;
}
export interface Patches {
  /** The colours of each patch, row by row. */
  list: number[][];
  /** How often each was seen. */
  often: number[];
  /** fits[d][p]: patches that may lie one square in direction d of p: 0 right, 1 down, 2 left, 3 up. */
  fits: Int32Array[][];
}
export const DX = [1, 0, -1, 0];
export const DY = [0, 1, 0, -1];
const turn = (p: number[]): number[] => p.map((_, i) => p[(PATCH - 1 - (i % PATCH)) * PATCH + Math.floor(i / PATCH)]!);
const flip = (p: number[]): number[] => p.map((_, i) => p[Math.floor(i / PATCH) * PATCH + PATCH - 1 - (i % PATCH)]!);

export function learn(s: Sample): Patches {
  const seen = new Map<string, number>();
  const list: number[][] = [];
  const often: number[] = [];
  for (let y = 0; y < s.h - (s.loops ? 0 : PATCH - 1); y++) {
    for (let x = 0; x < s.w - (s.loops ? 0 : PATCH - 1); x++) {
      let p = Array.from({ length: PATCH * PATCH }, (_, i) => s.at[((y + Math.floor(i / PATCH)) % s.h) * s.w + ((x + (i % PATCH)) % s.w)]!);
      for (let t = 0; t < s.turns; t++) {
        // Itself, its mirror image, turned a quarter, that one's mirror image, and so on.
        const q = t & 1 ? flip(p) : p;
        const k = q.join();
        const at = seen.get(k);
        if (at === undefined) {
          seen.set(k, list.length);
          list.push(q);
          often.push(1);
        } else often[at]!++;
        if (t & 1) p = turn(p);
      }
    }
  }
  // Two patches fit if, laid a square apart, they agree wherever they overlap.
  const agree = (a: number[], b: number[], dx: number, dy: number): boolean => {
    for (let y = Math.max(0, dy); y < Math.min(PATCH, PATCH + dy); y++) for (let x = Math.max(0, dx); x < Math.min(PATCH, PATCH + dx); x++) if (a[y * PATCH + x] !== b[(y - dy) * PATCH + x - dx]) return false;
    return true;
  };
  const fits = [0, 1, 2, 3].map((d) => list.map((a) => Int32Array.from(list.map((b, j) => (agree(a, b, DX[d]!, DY[d]!) ? j : -1)).filter((j) => j >= 0))));
  return { list, often, fits };
}

export class Wave {
  readonly w: number;
  readonly h: number;
  readonly p: Patches;
  readonly n: number;
  /** open[cell × patches + patch]: still possible here. */
  open: Uint8Array;
  /** Patches left at each cell, and the sums its doubt is worked out from. */
  left: Int32Array;
  private sum: Float64Array;
  private sumLog: Float64Array;
  /** For each cell, patch and direction: how many patches next door still allow it. */
  private support: Int32Array;
  private noise: Float64Array;
  private stack: number[] = [];
  /** Settled cells in the order they were chosen, and those struck out lately, for the drawing. */
  settled = 0;
  touched: number[] = [];
  state: "going" | "done" | "stuck" = "going";
  /** Cells that may not be looked at past the edge: the picture does not loop. */
  readonly loops: boolean;
  private rand: () => number;
  private logs: number[];
  constructor(p: Patches, w: number, h: number, loops: boolean, seed: number) {
    this.p = p;
    this.w = w;
    this.h = h;
    this.n = p.list.length;
    this.loops = loops;
    this.rand = random(seed);
    this.logs = p.often.map((v) => v * Math.log(v));
    const cells = w * h;
    this.open = new Uint8Array(cells * this.n).fill(1);
    this.left = new Int32Array(cells).fill(this.n);
    this.sum = new Float64Array(cells).fill(p.often.reduce((a, b) => a + b, 0));
    this.sumLog = new Float64Array(cells).fill(this.logs.reduce((a, b) => a + b, 0));
    this.noise = Float64Array.from({ length: cells }, () => this.rand() * 1e-3);
    this.support = new Int32Array(cells * this.n * 4);
    for (let c = 0; c < cells; c++) for (let q = 0; q < this.n; q++) for (let d = 0; d < 4; d++) this.support[(c * this.n + q) * 4 + d] = p.fits[d]![q]!.length;
    // What can have no neighbour at all on some side can only stand at an edge.
    for (let c = 0; c < cells; c++) for (let q = 0; q < this.n; q++) for (let d = 0; d < 4; d++) if (this.support[(c * this.n + q) * 4 + d] === 0 && this.next(c, d) >= 0) this.strike(c, q);
    this.spread();
  }
  private next(c: number, d: number): number {
    const x = (c % this.w) + DX[d]!;
    const y = Math.floor(c / this.w) + DY[d]!;
    if (this.loops) return ((y + this.h) % this.h) * this.w + ((x + this.w) % this.w);
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : y * this.w + x;
  }
  private strike(c: number, q: number): void {
    const k = c * this.n + q;
    if (!this.open[k]) return;
    this.open[k] = 0;
    this.left[c]!--;
    this.sum[c]! -= this.p.often[q]!;
    this.sumLog[c]! -= this.logs[q]!;
    this.stack.push(c, q);
    this.touched.push(c);
    if (this.left[c] === 0) this.state = "stuck";
  }
  /** Follows up everything struck out: what stood only on that falls too. */
  private spread(): void {
    const { n, support, p } = this;
    while (this.stack.length && this.state !== "stuck") {
      const q = this.stack.pop()!;
      const c = this.stack.pop()!;
      for (let d = 0; d < 4; d++) {
        const o = this.next(c, d);
        if (o < 0) continue;
        const back = (d + 2) % 4;
        for (const r of p.fits[d]![q]!) {
          const k = (o * n + r) * 4 + back;
          if (--support[k]! === 0) this.strike(o, r);
        }
      }
    }
    this.stack.length = 0;
  }
  /** Doubt at a cell (Shannon's entropy), a hair uneven so that ties fall at random. */
  doubt(c: number): number {
    const s = this.sum[c]!;
    return Math.log(s) - this.sumLog[c]! / s + this.noise[c]!;
  }
  /** Settles one cell. */
  step(): void {
    if (this.state !== "going") return;
    let [best, least] = [-1, Infinity];
    for (let c = 0; c < this.left.length; c++) {
      if (this.left[c]! <= 1) continue;
      const e = this.doubt(c);
      if (e < least) [best, least] = [c, e];
    }
    if (best < 0) {
      this.state = "done";
      return;
    }
    let pick = this.rand() * this.sum[best]!;
    let chosen = -1;
    for (let q = 0; q < this.n; q++) {
      if (!this.open[best * this.n + q]) continue;
      chosen = q;
      pick -= this.p.often[q]!;
      if (pick <= 0) break;
    }
    this.settle(best, chosen);
  }
  settle(c: number, q: number): void {
    for (let r = 0; r < this.n; r++) if (r !== q) this.strike(c, r);
    this.settled++;
    this.spread();
  }
  /** Allows at a cell only patches whose first square has this colour. False if that cannot be. */
  insist(c: number, colour: number): boolean {
    let any = false;
    for (let q = 0; q < this.n; q++) if (this.open[c * this.n + q] && this.p.list[q]![0] === colour) any = true;
    if (!any) return false;
    for (let q = 0; q < this.n; q++) if (this.p.list[q]![0] !== colour) this.strike(c, q);
    this.spread();
    return this.state !== "stuck";
  }
  /** The mixture of colours still possible at a cell. */
  mix(c: number, colours: number[][]): [number, number, number] {
    let [r, g, b, s] = [0, 0, 0, 0];
    for (let q = 0; q < this.n; q++) {
      if (!this.open[c * this.n + q]) continue;
      const v = colours[this.p.list[q]![0]!]!;
      const w = this.p.often[q]!;
      r += v[0]! * w;
      g += v[1]! * w;
      b += v[2]! * w;
      s += w;
    }
    return s ? [r / s, g / s, b / s] : [255, 0, 90];
  }
  colour(c: number): number {
    for (let q = 0; q < this.n; q++) if (this.open[c * this.n + q]) return this.p.list[q]![0]!;
    return -1;
  }
}
const read = (rows: string[], loops: boolean, turns: number): Sample => ({ w: rows[0]!.length, h: rows.length, at: rows.flatMap((r) => Array.from(r, (c) => ".#~+o*".indexOf(c))), loops, turns });
/** Samples to learn from: small pictures in up to six colours. */
export const SAMPLES: Record<string, { sample: Sample; colours: number[][] }> = {
  "Rooms": {
    colours: [[232, 224, 205], [52, 58, 74], [96, 150, 200], [186, 142, 96], [200, 80, 70], [250, 220, 120]],
    sample: read(["###############", "#.....#........", "#.....#........", "#.....+........", "#.....#........", "###+###........", "#.....######+##", "#.....#........", "#.....#........", "#.....+........", "#.....#........", "#.....#........"], true, 8),
  },
  "Islands": {
    colours: [[70, 138, 74], [44, 98, 58], [48, 108, 168], [226, 206, 146], [236, 236, 240], [90, 90, 90]],
    sample: read(["~~~~~~~~~~~~~~~~", "~~~~~~++++~~~~~~", "~~~+++....++~~~~", "~~+..........+~~", "~~+...##......+~", "~+...####.....+~", "~+...###......+~", "~~+..........+~~", "~~~++...++..+~~~", "~~~~~+++~~++~~~~", "~~~~~~~~~~~~~~~~", "~~~~~~~~~~~~~~~~"], true, 8),
  },
  "Circuit": {
    colours: [[22, 62, 52], [214, 176, 92], [90, 200, 160], [180, 190, 200], [220, 90, 80], [250, 250, 250]],
    sample: read(["................", ".####o..........", ".#....#####.....", ".#........#..o..", ".#..o.....#..#..", ".#..#######..#..", ".#...........#..", ".#######o....#..", ".............#..", "...o##########..", "................", "................"], true, 8),
  },
  "Flowers": {
    colours: [[158, 206, 232], [66, 140, 62], [122, 84, 52], [238, 196, 62], [222, 86, 104], [250, 240, 200]],
    sample: read(["................", "...o........+...", "..o*o......+*+..", "...o....o...+...", "...#...o*o..#...", "...##...o...#...", "....#...#..##...", "....#..##..#....", "....####...#....", ".......#####....", ".......#........", "~~~~~~~~~~~~~~~~"], false, 2),
  },
  "Knots": {
    colours: [[28, 30, 42], [230, 120, 70], [90, 150, 220], [240, 210, 120], [150, 100, 200], [250, 250, 250]],
    sample: read([".#..#...........", "##..############", "................", "####.##########.", "...#.#........#.", "...#.#..####..#.", "...#.#..#..#..#.", "####.####..#..#.", "...........#..#.", "############..#.", "..............#.", ".#..#.........#."], true, 8),
  },
};
