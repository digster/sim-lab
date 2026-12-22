// People who see each other coming. Each works out which of its velocities
// would run into each of the others within the next few seconds, and changes
// just enough to avoid it; but only *half* enough, trusting the other to do
// the other half (ORCA: van den Berg, Guy, Lin and Manocha, 2011).
//
// For one other, the velocities that will do lie on one side of a line. For
// all others they lie on the right side of every line, and the best is the one
// nearest to what was wanted: a small linear programme, solved by taking the
// lines one at a time.

import { random } from "../shared/kit.ts";

/** Allowed velocities lie to the left of the direction (dx, dy) through (px, py). */
export interface Line {
  px: number;
  py: number;
  dx: number;
  dy: number;
}
const det = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;

/** The line for one other: at (x, y) from me, moving at (u, v) against me, both of radius r together; `share` of the change is mine. */
export function half(x: number, y: number, u: number, v: number, r: number, vx: number, vy: number, share: number, horizon: number, dt: number): Line {
  const d2 = x * x + y * y;
  let dx: number;
  let dy: number;
  let ux: number;
  let uy: number;
  if (d2 > r * r) {
    // From the middle of the rounded end of the cone of velocities that would meet.
    const wx = u - x / horizon;
    const wy = v - y / horizon;
    const w2 = wx * wx + wy * wy;
    const dot = wx * x + wy * y;
    if (dot < 0 && dot * dot > r * r * w2) {
      // Nearest to the rounded end.
      const w = Math.sqrt(w2) || 1e-9;
      [dx, dy] = [wy / w, -wx / w];
      const k = r / horizon - w;
      [ux, uy] = [(wx / w) * k, (wy / w) * k];
    } else {
      // Nearest to one of its sides.
      const leg = Math.sqrt(d2 - r * r);
      if (det(x, y, wx, wy) > 0) [dx, dy] = [(x * leg - y * r) / d2, (x * r + y * leg) / d2];
      else [dx, dy] = [-(x * leg + y * r) / d2, -(-x * r + y * leg) / d2];
      const along = u * dx + v * dy;
      [ux, uy] = [along * dx - u, along * dy - v];
    }
  } else {
    // Touching already: apart by the next step.
    const wx = u - x / dt;
    const wy = v - y / dt;
    const w = Math.hypot(wx, wy) || 1e-9;
    [dx, dy] = [wy / w, -wx / w];
    const k = r / dt - w;
    [ux, uy] = [(wx / w) * k, (wy / w) * k];
  }
  return { px: vx + share * ux, py: vy + share * uy, dx, dy };
}
/** Best velocity on line `no`, given the lines before it. Null if there is none. */
function along(lines: Line[], no: number, top: number, wx: number, wy: number, direction: boolean): [number, number] | null {
  const l = lines[no]!;
  const dot = l.px * l.dx + l.py * l.dy;
  const disc = dot * dot + top * top - (l.px * l.px + l.py * l.py);
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  let lo = -dot - s;
  let hi = -dot + s;
  for (let i = 0; i < no; i++) {
    const o = lines[i]!;
    const den = det(l.dx, l.dy, o.dx, o.dy);
    const num = det(o.dx, o.dy, l.px - o.px, l.py - o.py);
    if (Math.abs(den) < 1e-6) {
      if (num < 0) return null;
      continue;
    }
    const t = num / den;
    if (den >= 0) hi = Math.min(hi, t);
    else lo = Math.max(lo, t);
    if (lo > hi) return null;
  }
  const t = direction ? (wx * l.dx + wy * l.dy > 0 ? hi : lo) : Math.min(hi, Math.max(lo, l.dx * (wx - l.px) + l.dy * (wy - l.py)));
  return [l.px + t * l.dx, l.py + t * l.dy];
}
/** The allowed velocity nearest the wanted one (or furthest that way), no faster than `top`. Returns how many lines it could keep to. */
function plane(lines: Line[], top: number, wx: number, wy: number, direction: boolean): { v: [number, number]; upto: number } {
  const w = Math.hypot(wx, wy);
  let v: [number, number] = direction ? [wx * top, wy * top] : w > top ? [(wx / w) * top, (wy / w) * top] : [wx, wy];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (det(l.dx, l.dy, l.px - v[0], l.py - v[1]) > 0) {
      const next = along(lines, i, top, wx, wy, direction);
      if (!next) return { v, upto: i };
      v = next;
    }
  }
  return { v, upto: lines.length };
}
/** The velocity to take. If no velocity will do for all, the one that breaks the worst line least. */
export function best(lines: Line[], top: number, wx: number, wy: number): [number, number] {
  let { v, upto } = plane(lines, top, wx, wy, false);
  let worst = 0;
  for (let i = upto; i < lines.length; i++) {
    const l = lines[i]!;
    if (det(l.dx, l.dy, l.px - v[0], l.py - v[1]) <= worst) continue;
    // Lines half-way between this one and each before it: on them both are broken alike.
    const mid: Line[] = [];
    for (let j = 0; j < i; j++) {
      const o = lines[j]!;
      const d = det(l.dx, l.dy, o.dx, o.dy);
      let px: number;
      let py: number;
      if (Math.abs(d) < 1e-6) {
        if (l.dx * o.dx + l.dy * o.dy > 0) continue;
        [px, py] = [(l.px + o.px) / 2, (l.py + o.py) / 2];
      } else {
        const t = det(o.dx, o.dy, l.px - o.px, l.py - o.py) / d;
        [px, py] = [l.px + t * l.dx, l.py + t * l.dy];
      }
      const [dx, dy] = [o.dx - l.dx, o.dy - l.dy];
      const n = Math.hypot(dx, dy) || 1e-9;
      mid.push({ px, py, dx: dx / n, dy: dy / n });
    }
    const got = plane(mid, top, -l.dy, l.dx, true);
    if (got.upto === mid.length) v = got.v;
    worst = det(l.dx, l.dy, l.px - v[0], l.py - v[1]);
  }
  return v;
}

export type Method = "Half each (ORCA)" | "Each alone" | "Pushed apart" | "Eyes shut";
export class Walkers {
  readonly n: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  gx: Float64Array;
  gy: Float64Array;
  /** Which stream each belongs to. */
  kind: Uint8Array;
  readonly r = 0.28;
  readonly pace = 1.35;
  readonly scene: string;
  readonly size: [number, number];
  time = 0;
  /** Pairs that bump into each other, counted when they first touch; and how much further than straight all have walked. */
  bumps = 0;
  walked = 0;
  /** How much they change their minds: metres a second, a second, averaged over all and lately. */
  dither = 0;
  done = 0;
  private touching = new Set<number>();
  private rand: () => number;
  constructor(scene: string, n: number, seed = 1) {
    this.scene = scene;
    this.rand = random(seed);
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.gx = new Float64Array(n);
    this.gy = new Float64Array(n);
    this.kind = new Uint8Array(n);
    this.n = n;
    const ring = Math.max(5, (n * 0.85) / (2 * Math.PI));
    this.size = scene === "Across a circle" ? [2 * ring + 2, 2 * ring + 2] : scene === "Two streams" ? [30, 9] : [22, 22];
    const [w, h] = this.size;
    for (let i = 0; i < n; i++) {
      if (scene === "Across a circle") {
        const a = (i / n) * Math.PI * 2;
        // Not quite a circle: from a perfect one everyone would slow down alike and stop, each waiting for the rest.
        const out = ring - 0.9 * this.rand();
        this.x[i] = w / 2 + out * Math.cos(a);
        this.y[i] = h / 2 + out * Math.sin(a);
        this.gx[i] = w - this.x[i]!;
        this.gy[i] = h - this.y[i]!;
        this.kind[i] = Math.floor((i / n) * 6);
      } else {
        this.kind[i] = scene === "Two streams" ? i % 2 : i % 4;
        for (let k = 0; k < 300; k++) {
          this.x[i] = this.rand() * w;
          this.y[i] = scene === "Two streams" ? 0.5 + this.rand() * (h - 1) : this.rand() * h;
          if (scene !== "Two streams") {
            // Four streams, each in its own arm of the crossing.
            const lane = w / 2 + (this.rand() - 0.5) * 7;
            if (this.kind[i]! < 2) this.y[i] = lane;
            else this.x[i] = lane;
          }
          let clear = true;
          for (let j = 0; j < i && clear; j++) clear = Math.hypot(this.x[j]! - this.x[i]!, this.y[j]! - this.y[i]!) > 0.6;
          if (clear) break;
        }
      }
    }
    this.start();
  }
  private start(): void {
    this.straight = 0;
    for (let i = 0; i < this.n; i++) this.straight += Math.hypot(this.gx[i]! - this.x[i]!, this.gy[i]! - this.y[i]!);
  }
  straight = 0;
  /** What each would like to do now. */
  private wish(i: number): [number, number] {
    if (this.scene === "Across a circle") {
      const dx = this.gx[i]! - this.x[i]!;
      const dy = this.gy[i]! - this.y[i]!;
      const d = Math.hypot(dx, dy);
      const s = Math.min(this.pace, d * 2);
      return d < 1e-6 ? [0, 0] : [(dx / d) * s, (dy / d) * s];
    }
    const mid = this.size[1] / 2;
    const k = this.kind[i]!;
    // Along its stream, drifting back to it if pushed out.
    const back = (v: number, m: number, wide: number): number => (v > m + wide ? -0.5 : v < m - wide ? 0.5 : 0);
    if (this.scene === "Two streams") return [k === 0 ? this.pace : -this.pace, back(this.y[i]!, mid, mid - 0.6)];
    if (k < 2) return [k === 0 ? this.pace : -this.pace, back(this.y[i]!, mid, 3.5)];
    return [back(this.x[i]!, mid, 3.5), k === 2 ? this.pace : -this.pace];
  }
  step(dt: number, method: Method, horizon: number): void {
    const { n, x, y, vx, vy, r } = this;
    const [w, h] = this.size;
    const loop = this.scene !== "Across a circle";
    const nx = new Float64Array(n);
    const ny = new Float64Array(n);
    const near = Math.min(6, this.pace * 2 * horizon + 2 * r);
    const wrap = (d: number, s: number): number => (loop ? (d > s / 2 ? d - s : d < -s / 2 ? d + s : d) : d);
    const now = new Set<number>();
    for (let i = 0; i < n; i++) {
      const [wx, wy] = this.wish(i);
      const others: { d: number; j: number; x: number; y: number }[] = [];
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = wrap(x[j]! - x[i]!, w);
        const dy = this.scene === "Four ways" ? wrap(y[j]! - y[i]!, h) : y[j]! - y[i]!;
        const d = Math.hypot(dx, dy);
        if (d < 2 * r - 0.02 && i < j) now.add(i * n + j);
        if (d < near) others.push({ d, j, x: dx, y: dy });
      }
      others.sort((a, b) => a.d - b.d);
      others.length = Math.min(others.length, 12);
      if (method === "Eyes shut") [nx[i], ny[i]] = [wx, wy];
      else if (method === "Pushed apart") {
        let [fx, fy] = [(wx - vx[i]!) / 0.5, (wy - vy[i]!) / 0.5];
        for (const o of others) {
          const push = 8 * Math.exp((2 * r - o.d) / 0.25);
          fx -= (o.x / (o.d || 1)) * push;
          fy -= (o.y / (o.d || 1)) * push;
        }
        [nx[i], ny[i]] = [vx[i]! + fx * dt, vy[i]! + fy * dt];
        const s = Math.hypot(nx[i]!, ny[i]!);
        const top = this.pace * 1.3;
        if (s > top) [nx[i], ny[i]] = [(nx[i]! / s) * top, (ny[i]! / s) * top];
      } else {
        const share = method === "Each alone" ? 1 : 0.5;
        // "Each alone" takes the other to go on as it is, and does all the avoiding itself.
        const lines = others.map((o) => half(o.x, o.y, vx[i]! - vx[o.j]!, vy[i]! - vy[o.j]!, 2 * r + 0.04, vx[i]!, vy[i]!, share, horizon, dt));
        if (loop && this.scene === "Two streams") {
          lines.unshift({ px: 0, py: (0.35 - y[i]!) / horizon, dx: 1, dy: 0 }, { px: 0, py: (h - 0.35 - y[i]!) / horizon, dx: -1, dy: 0 });
        }
        // A hair of unevenness, or two who meet head on would both stand still.
        const e = 0.1;
        [nx[i], ny[i]] = best(lines, this.pace * 1.3, wx + e * (this.rand() - 0.5), wy + e * (this.rand() - 0.5));
      }
    }
    for (const k of now) if (!this.touching.has(k)) this.bumps++;
    this.touching = now;
    this.done = 0;
    let turned = 0;
    for (let i = 0; i < n; i++) turned += Math.hypot(nx[i]! - vx[i]!, ny[i]! - vy[i]!);
    this.dither += (turned / n / dt - this.dither) * Math.min(1, dt / 2);
    for (let i = 0; i < n; i++) {
      vx[i] = nx[i]!;
      vy[i] = ny[i]!;
      x[i]! += vx[i]! * dt;
      y[i]! += vy[i]! * dt;
      this.walked += Math.hypot(vx[i]!, vy[i]!) * dt;
      if (loop) {
        x[i] = (x[i]! + w) % w;
        if (this.scene === "Four ways") y[i] = (y[i]! + h) % h;
        else y[i] = Math.min(h - 0.3, Math.max(0.3, y[i]!));
      } else if (Math.hypot(this.gx[i]! - x[i]!, this.gy[i]! - y[i]!) < 0.4) this.done++;
    }
    this.time += dt;
  }
  /** Turns everyone round, to go back where they came from. */
  back(): void {
    for (let i = 0; i < this.n; i++) {
      this.gx[i] = this.size[0] - this.gx[i]!;
      this.gy[i] = this.size[1] - this.gy[i]!;
    }
    this.walked = 0;
    this.bumps = 0;
    this.time = 0;
    this.start();
  }
  /** How fast they get on, against how fast they would like to. */
  progress(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) {
      const [wx, wy] = this.wish(i);
      const l = Math.hypot(wx, wy);
      s += l > 0.1 ? (this.vx[i]! * wx + this.vy[i]! * wy) / l / this.pace : 1;
    }
    return s / this.n;
  }
}
