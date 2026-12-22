// The optimal velocity model (Bando and others, 1995): traffic with
// everything left out but one habit. Each driver looks only at the gap,
// thinks of the speed that suits it, and drifts towards that speed:
//
//   dv/dt = κ [V(h) − v].
//
// κ is how briskly. If drivers answer slower than V(h) changes with the gap,
// κ < 2 V′(h), each overshoots a little more than the one ahead, and smooth
// flow breaks up by itself into fast road and jam.

import { random } from "../shared/kit.ts";

/** The speed that suits a headway (bumper to same bumper, m): nothing when nose to tail, all out on an open road. */
export interface Taste {
  top: number;
  /** Headway at which speed changes fastest, and over what range (m). */
  middle: number;
  range: number;
}
export const TASTE: Taste = { top: 30, middle: 25, range: 11.5 };
const bend = (t: Taste, h: number): number => Math.tanh((h - t.middle) / t.range);
export const suits = (t: Taste, h: number): number => Math.max(0, (t.top * (bend(t, h) + Math.tanh(t.middle / t.range))) / (1 + Math.tanh(t.middle / t.range)));
export const slope = (t: Taste, h: number): number => (t.top * (1 - bend(t, h) ** 2)) / t.range / (1 + Math.tanh(t.middle / t.range));
/** The range of headways for which smooth flow breaks up at this briskness, or null. */
export function breaks(t: Taste, kappa: number): [number, number] | null {
  // V′(h) = κ/2 at tanh² = 1 − κ/(2 V′max).
  const s = 1 - kappa / (2 * slope(t, t.middle));
  if (s <= 0) return null;
  const d = t.range * Math.atanh(Math.sqrt(s));
  return [t.middle - d, t.middle + d];
}

export class Line {
  readonly count: number;
  readonly length: number;
  x: Float64Array;
  v: Float64Array;
  kappa: number;
  taste: Taste;
  brake: Float64Array;
  time = 0;
  constructor(count: number, length: number, kappa: number, taste: Taste = TASTE, seed = 2) {
    this.count = count;
    this.length = length;
    this.kappa = kappa;
    this.taste = taste;
    const rand = random(seed);
    const h = length / count;
    // The smallest unevenness: a few centimetres.
    this.x = Float64Array.from({ length: count }, (_, i) => i * h + 0.05 * (rand() - 0.5));
    this.v = new Float64Array(count).fill(suits(taste, h));
    this.brake = new Float64Array(count);
  }
  headway(i: number, x: Float64Array = this.x): number {
    const d = x[(i + 1) % this.count]! - x[i]!;
    return i === this.count - 1 ? d + this.length : d;
  }
  /** One step by the classical Runge-Kutta method; places are kept unwrapped, and wrapped when drawn. */
  step(dt: number): void {
    const n = this.count;
    const speed = (x: Float64Array, v: Float64Array, out: Float64Array): void => {
      for (let i = 0; i < n; i++) out[i] = this.brake[i]! > 0 ? Math.max(-6, -v[i]! * 3) : this.kappa * (suits(this.taste, this.headway(i, x)) - v[i]!);
    };
    const [a1, a2, a3, a4] = [0, 0, 0, 0].map(() => new Float64Array(n)) as [Float64Array, Float64Array, Float64Array, Float64Array];
    const { x, v } = this;
    const move = (dx: Float64Array, dv: Float64Array, h: number): [Float64Array, Float64Array] => [x.map((q, i) => q + h * dx[i]!), v.map((q, i) => q + h * dv[i]!)];
    speed(x, v, a1);
    const [x2, v2] = move(v, a1, dt / 2);
    speed(x2, v2, a2);
    const [x3, v3] = move(v2, a2, dt / 2);
    speed(x3, v3, a3);
    const [x4, v4] = move(v3, a3, dt);
    speed(x4, v4, a4);
    for (let i = 0; i < n; i++) {
      x[i]! += (dt / 6) * (v[i]! + 2 * v2[i]! + 2 * v3[i]! + v4[i]!);
      v[i] = Math.max(0, v[i]! + (dt / 6) * (a1[i]! + 2 * a2[i]! + 2 * a3[i]! + a4[i]!));
      if (this.brake[i]! > 0) this.brake[i]! -= dt;
    }
    this.time += dt;
  }
  mean(): number {
    return this.v.reduce((a, b) => a + b, 0) / this.count;
  }
  spread(): number {
    const m = this.mean();
    return Math.sqrt(this.v.reduce((a, b) => a + (b - m) ** 2, 0) / this.count);
  }
}
