// An arm in the plane: links end to end, a joint at the near end of each.
// Going from joint angles to where the hand is ("forward kinematics") is
// adding up arrows. Going back, from where the hand should be to angles, is
// what the methods here are for.

import { clamp, random } from "./kit.ts";

export interface Ball {
  x: number;
  y: number;
  r: number;
}
export class Arm {
  readonly n: number;
  readonly lengths: Float64Array;
  /** Each joint's angle from the link before it; the first from the x axis (radians). */
  readonly angle: Float64Array;
  /** How far any joint but the first can bend, either way. */
  bend = Math.PI;
  /** Joints, base to hand. */
  readonly x: Float64Array;
  readonly y: Float64Array;

  constructor(n: number, reach = 1.6, taper = 0.85) {
    this.n = n;
    this.lengths = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.lengths[i] = taper ** ((i * 3) / Math.max(n - 1, 3));
    for (let i = 0; i < n; i++) this.lengths[i]! *= reach / sum;
    this.angle = new Float64Array(n);
    this.x = new Float64Array(n + 1);
    this.y = new Float64Array(n + 1);
    this.rest();
  }
  /** A relaxed pose: up, then curling over. */
  rest(): void {
    this.angle.fill(-1.6 / this.n);
    this.angle[0] = Math.PI * 0.75;
    this.place();
  }
  get reach(): number {
    return this.lengths.reduce((a, b) => a + b, 0);
  }
  /** Works out the joints' places. */
  place(): void {
    let a = 0;
    for (let i = 0; i < this.n; i++) {
      a += this.angle[i]!;
      this.x[i + 1] = this.x[i]! + this.lengths[i]! * Math.cos(a);
      this.y[i + 1] = this.y[i]! + this.lengths[i]! * Math.sin(a);
    }
  }
  /** Keeps every joint within what it can do, and angles within half a turn. */
  limit(): void {
    for (let i = 0; i < this.n; i++) {
      const a = Math.atan2(Math.sin(this.angle[i]!), Math.cos(this.angle[i]!));
      this.angle[i] = i === 0 ? a : clamp(a, -this.bend, this.bend);
    }
  }
  off(tx: number, ty: number): number {
    return Math.hypot(tx - this.x[this.n]!, ty - this.y[this.n]!);
  }
  copy(): Arm {
    const b = new Arm(this.n);
    b.lengths.set(this.lengths);
    b.angle.set(this.angle);
    b.bend = this.bend;
    b.place();
    return b;
  }
}

/** Distance from a ball's middle to a link, how far along the link the nearest place is (0…1), and the way out. */
export function nearest(ax: number, ay: number, bx: number, by: number, x: number, y: number): [number, number, number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const ox = ax + dx * t - x;
  const oy = ay + dy * t - y;
  const d = Math.hypot(ox, oy);
  return d > 1e-9 ? [d, t, ox / d, oy / d] : [0, t, 0, 1];
}
/** Half the thickness of a link. */
export const THICK = 0.035;
/** Room between the arm and the nearest ball: negative if it is in one. */
export function room(arm: Arm, balls: Ball[]): number {
  let least = Infinity;
  for (let i = 0; i < arm.n; i++) for (const b of balls) least = Math.min(least, nearest(arm.x[i]!, arm.y[i]!, arm.x[i + 1]!, arm.y[i + 1]!, b.x, b.y)[0] - b.r - THICK);
  return least;
}

/** Places a target may jump to: within reach, not too near the base, clear of the balls. */
export function places(seed: number, reach: number, balls: Ball[] = []): () => [number, number] {
  const rand = random(seed);
  return () => {
    for (let k = 0; ; k++) {
      const a = rand() * Math.PI * 2;
      const r = reach * (0.3 + 0.62 * Math.sqrt(rand()));
      const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
      if (k > 60 || balls.every((b) => Math.hypot(x - b.x, y - b.y) > b.r + 0.12)) return [x, y];
    }
  };
}

/**
 * Up to `count` different ways to have the hand at a place, clear of the
 * balls: from random poses, each walked there by damped least squares.
 */
export function poses(arm: Arm, tx: number, ty: number, balls: Ball[], rand: () => number, count: number, clear = 0.01): Float64Array[] {
  const found: Float64Array[] = [];
  const a = arm.copy();
  for (let k = 0; k < count * 30 && found.length < count; k++) {
    if (k > 0) for (let i = 0; i < a.n; i++) a.angle[i] = i === 0 ? (rand() * 2 - 1) * Math.PI : (rand() * 2 - 1) * Math.min(a.bend, 2);
    a.place();
    for (let it = 0; it < 60 && a.off(tx, ty) > 0.002; it++) {
      const ex = tx - a.x[a.n]!;
      const ey = ty - a.y[a.n]!;
      let [xx, xy, yy] = [0.004, 0, 0.004];
      for (let i = 0; i < a.n; i++) {
        const jx = -(a.y[a.n]! - a.y[i]!);
        const jy = a.x[a.n]! - a.x[i]!;
        xx += jx * jx;
        xy += jx * jy;
        yy += jy * jy;
      }
      const det = xx * yy - xy * xy;
      const fx = (yy * ex - xy * ey) / det;
      const fy = (xx * ey - xy * ex) / det;
      const hx = a.x[a.n]!;
      const hy = a.y[a.n]!;
      for (let i = 0; i < a.n; i++) a.angle[i]! += clamp(-(hy - a.y[i]!) * fx + (hx - a.x[i]!) * fy, -0.5, 0.5);
      a.limit();
      a.place();
    }
    if (a.off(tx, ty) > 0.01 || room(a, balls) < clear) continue;
    if (found.every((f) => f.some((v, i) => Math.abs(Math.atan2(Math.sin(v - a.angle[i]!), Math.cos(v - a.angle[i]!))) > 0.35))) found.push(a.angle.slice());
  }
  return found;
}
/** The same pose as `to`, with its first joint wound so as to be nearest `from`. */
export function unwind(from: ArrayLike<number>, to: Float64Array): Float64Array {
  const out = to.slice();
  out[0] = from[0]! + Math.atan2(Math.sin(to[0]! - from[0]!), Math.cos(to[0]! - from[0]!));
  return out;
}
export const BALLS: Ball[] = [
  { x: 0.62, y: 0.62, r: 0.2 },
  { x: -0.55, y: 0.75, r: 0.17 },
  { x: 0.95, y: -0.35, r: 0.22 },
  { x: -0.7, y: -0.55, r: 0.2 },
];
