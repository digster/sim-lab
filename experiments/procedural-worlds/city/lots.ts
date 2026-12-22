// A city by cutting. The land is one large shape with corners. Cut it in two
// along a wide avenue, square to its longer side; cut the halves again, with
// narrower streets, until the pieces are the size of blocks. Cut the blocks
// without streets, into plots that each touch one. On every plot stands a
// house, higher the nearer the middle of town.

import { gaussian, random } from "../shared/kit.ts";

export type P = [number, number];
export interface Plan {
  /** Average block (m²), and how far cuts stray from the middle and from square (0…1). */
  block: number;
  stray: number;
  /** Shape of the land: 0 a rectangle, 1 a circle of avenues round a middle. */
  layout: "Grid" | "Rings and rays" | "Old town";
  /** Highest building in the middle (floors), and how quickly height falls off (m). */
  tall: number;
  falloff: number;
  parks: number;
}
export interface Lot {
  shape: P[];
  /** Floors, 0 for a park; and what it is. */
  floors: number;
  use: "house" | "office" | "park" | "square";
  /** Depth of cutting at which it came about. */
  level: number;
  tone: number;
}
export interface Street {
  a: P;
  b: P;
  wide: number;
  level: number;
}
export const area = (p: P[]): number => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0)) / 2;
export const middle = (p: P[]): P => {
  // By area, so that a crowd of corners on one side does not count for more.
  let [x, y, s] = [0, 0, 0];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const c = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * c;
    y += (a[1] + b[1]) * c;
    s += c;
  });
  return Math.abs(s) < 1e-9 ? p[0]! : [x / (3 * s), y / (3 * s)];
};
/** The part of a convex shape on the left of a line through `at` with direction `d`. */
export function half(p: P[], at: P, d: P): P[] {
  const side = (q: P): number => d[0] * (q[1] - at[1]) - d[1] * (q[0] - at[0]);
  const out: P[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [sa, sb] = [side(a), side(b)];
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}
/** Moves every side inwards by so much. */
export function inset(p: P[], by: number): P[] {
  let out = p;
  // Anticlockwise shapes have their inside on the left of every side.
  const ccw = p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0) > 0;
  const q = ccw ? p : [...p].reverse();
  out = q;
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return;
    const d: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    out = half(out, [a[0] - d[1] * by, a[1] + d[0] * by], d);
  });
  return out;
}
/** Direction of the longest way across, from the sides: that of the tightest box round it. */
export function lengthways(p: P[]): { d: P; long: number; short: number } {
  let best = { d: [1, 0] as P, long: 1, short: Infinity };
  let least = Infinity;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return;
    const d: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const u = p.map((q) => q[0] * d[0] + q[1] * d[1]);
    const v = p.map((q) => -q[0] * d[1] + q[1] * d[0]);
    const [w, h] = [Math.max(...u) - Math.min(...u), Math.max(...v) - Math.min(...v)];
    if (w * h < least) {
      least = w * h;
      best = w >= h ? { d, long: w, short: h } : { d: [-d[1], d[0]], long: h, short: w };
    }
  });
  return best;
}
export class City {
  lots: Lot[] = [];
  streets: Street[] = [];
  /** Pieces still to be cut. */
  queue: { shape: P[]; level: number; block: boolean }[] = [];
  readonly size: number;
  readonly plan: Plan;
  deepest = 0;
  private rand: () => number;
  constructor(size: number, plan: Plan, seed: number) {
    this.size = size;
    this.plan = plan;
    this.rand = random(seed);
    const s = size / 2;
    if (plan.layout === "Rings and rays") {
      // Eight sectors, two rings each, round an open square.
      const n = 8;
      for (let k = 0; k < n; k++) {
        const [a, b] = [(k / n) * 6.2832 + 0.2, ((k + 1) / n) * 6.2832 + 0.2];
        const at = (r: number, t: number): P => [r * Math.cos(t), r * Math.sin(t)];
        for (const [r0, r1, l] of [[0.14, 0.42, 0], [0.45, 0.74, 1], [0.77, 1.06, 2]] as const) {
          const q = inset([at(r0 * s, a), at(r1 * s, a), at(r1 * s * 1.03, (a + b) / 2), at(r1 * s, b), at(r0 * s, b)], 5);
          if (q.length > 2) this.queue.push({ shape: q, level: l, block: false });
          this.streets.push({ a: at(r1 * s * 1.015, a), b: at(r1 * s * 1.015, b), wide: 9, level: 0 });
        }
        this.streets.push({ a: at(0.1 * s, a), b: at(1.06 * s, a), wide: 11, level: 0 });
      }
      this.lots.push({ shape: Array.from({ length: 16 }, (_, k): P => [0.11 * s * Math.cos(k * 0.3927), 0.11 * s * Math.sin(k * 0.3927)]), floors: 0, use: "square", level: 0, tone: 0.5 });
    } else {
      const wob = plan.layout === "Old town" ? 0.16 : 0;
      const n = plan.layout === "Old town" ? 11 : 4;
      const shape = Array.from({ length: n }, (_, k): P => {
        const a = n === 4 ? Math.PI / 4 + (k * Math.PI) / 2 : (k / n) * 6.2832;
        const r = n === 4 ? s * Math.SQRT2 : s * 1.02 * (1 + wob * (this.rand() - 0.5));
        return [r * Math.cos(a), r * Math.sin(a)];
      });
      this.queue.push({ shape, level: 0, block: false });
    }
  }
  get done(): boolean {
    return this.queue.length === 0;
  }
  /** Cuts the largest piece left. */
  step(): void {
    let at = 0;
    this.queue.forEach((q, i) => {
      if (q.level < this.queue[at]!.level) at = i;
    });
    const piece = this.queue[at];
    if (!piece) return;
    this.queue[at] = this.queue[this.queue.length - 1]!;
    this.queue.pop();
    const { plan, rand } = this;
    const { shape, level } = piece;
    this.deepest = Math.max(this.deepest, level);
    const a = area(shape);
    const { d, long, short } = lengthways(shape);
    if (piece.block) {
      // Within a block: plots, until they are the size for a house.
      if (a < 340 || short < 9) {
        this.build(shape, level);
        return;
      }
      this.cut(shape, d, long, 0, level, true, 0.12);
      return;
    }
    if (a < plan.block * (0.75 + 0.6 * rand())) {
      if (rand() < plan.parks) this.lots.push({ shape: inset(shape, 1.5), floors: 0, use: "park", level, tone: rand() });
      else this.queue.push({ shape: inset(shape, 1.8), level: level + 1, block: true });
      return;
    }
    const wide = Math.max(5, (plan.layout === "Old town" ? 10 : 15) * 0.72 ** level);
    this.cut(shape, d, long, wide, level, false, plan.stray);
  }
  private cut(shape: P[], d: P, long: number, wide: number, level: number, block: boolean, stray: number): void {
    const { rand } = this;
    const m = middle(shape);
    // Across the longer way, somewhere near the middle, and not quite square.
    const off = (rand() - 0.5) * long * 0.45 * stray;
    const lean = gaussian(rand) * 0.22 * stray;
    const at: P = [m[0] + d[0] * off, m[1] + d[1] * off];
    const c: P = [-d[1] * Math.cos(lean) - d[0] * Math.sin(lean), d[0] * Math.cos(lean) - d[1] * Math.sin(lean)];
    const n: P = [-c[1], c[0]];
    const left = half(shape, [at[0] + (n[0] * wide) / 2, at[1] + (n[1] * wide) / 2], c);
    const right = half(shape, [at[0] - (n[0] * wide) / 2, at[1] - (n[1] * wide) / 2], [-c[0], -c[1]]);
    for (const p of [left, right]) if (p.length > 2 && area(p) > 60) this.queue.push({ shape: p, level: level + 1, block });
    if (wide > 0) {
      // The street itself: from side to side of the piece.
      const t = shape.map((q) => (q[0] - at[0]) * c[0] + (q[1] - at[1]) * c[1]);
      const [lo, hi] = [Math.min(...t), Math.max(...t)];
      this.streets.push({ a: [at[0] + c[0] * lo, at[1] + c[1] * lo], b: [at[0] + c[0] * hi, at[1] + c[1] * hi], wide, level });
    }
  }
  private build(shape: P[], level: number): void {
    const { plan, rand } = this;
    const m = middle(shape);
    const far = Math.hypot(...m);
    const high = plan.tall * Math.exp(-((far / plan.falloff) ** 2)) * (0.45 + 1.1 * rand() ** 1.5);
    const base = 2 + 3.5 * rand() * Math.exp(-far / (plan.falloff * 2.4));
    const floors = Math.max(1, Math.round(Math.max(high, base)));
    const lot = inset(shape, floors > 9 ? 2.4 : 0.5 + 1.2 * rand());
    if (lot.length < 3 || area(lot) < 40) {
      this.lots.push({ shape, floors: 0, use: "park", level, tone: rand() });
      return;
    }
    this.lots.push({ shape: lot, floors, use: floors > 8 ? "office" : "house", level, tone: rand() });
  }
}
