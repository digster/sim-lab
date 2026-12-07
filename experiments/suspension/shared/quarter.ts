// The quarter car: one corner of the reference car, as two masses on two
// springs. The body's share above the wheel (the sprung mass ms) sits on the
// suspension spring ks and damper; the wheel, hub and brake (the unsprung
// mass mu) sits on the tyre, a stiff spring kt, which follows the road.
//
//     ms z̈s = −ks (zs − zu) − F
//     mu z̈u =  ks (zs − zu) + F − kt (zu − zr)
//
// with F the damper's force, c (żs − żu) for a passive damper. Heights are
// from the static position (gravity is balanced there). Integrated with
// fourth-order Runge-Kutta at 0.5 ms (the wheel hops at about 12 Hz).
//
// The reference corner (a front one): 320 kg above a 40 kg wheel, the body
// bouncing at 1.2 Hz on its spring, a 200 kN/m tyre; the damper's ratio ζ
// to the body's critical damping 2 √(ks ms).
//
// Measured as a ride engineer does: comfort as the body's acceleration
// (RMS), road holding as the tyre's load varying about its static value
// (RMS, as a share of the static load), and the suspension's travel.

import { G } from "./constants.ts";

export interface Corner {
  /** Sprung and unsprung masses (kg), suspension and tyre stiffness (N/m), damping (N s/m). */
  ms: number;
  mu: number;
  ks: number;
  kt: number;
  c: number;
}

/** A corner with its body frequency (Hz) and damping ratio. */
export function corner(frequency = 1.2, ratio = 0.3, ms = 320, mu = 40, kt = 200000): Corner {
  const ks = ms * (2 * Math.PI * frequency) ** 2;
  return { ms, mu, ks, kt, c: 2 * ratio * Math.sqrt(ks * ms) };
}

/** The state: body and wheel heights (m) and speeds (m/s). */
export interface State {
  zs: number;
  vs: number;
  zu: number;
  vu: number;
}

/** A damper law: the force (N, pushing the body down and the wheel up for positive values) from the state. */
export type Damper = (s: State) => number;

export function passive(c: number): Damper {
  return (s) => c * (s.vs - s.vu);
}

export class QuarterCar {
  readonly p: Corner;
  s: State = { zs: 0, vs: 0, zu: 0, vu: 0 };
  /** The body's acceleration (m/s²) and the tyre's load (N, static included) after the last step. */
  accel = 0;
  load: number;

  constructor(p: Corner) {
    this.p = p;
    this.load = (p.ms + p.mu) * G;
  }

  private derive(s: State, zr: number, damper: Damper): [number, number, number, number] {
    const p = this.p;
    const spring = p.ks * (s.zs - s.zu);
    const f = damper(s);
    // The tyre cannot pull the wheel down: it leaves the road when it would.
    const tyre = Math.max(-(p.ms + p.mu) * G, -p.kt * (s.zu - zr));
    return [s.vs, (-spring - f) / p.ms, s.vu, (spring + f + tyre) / p.mu];
  }

  private lastRoad: number | null = null;

  /**
   * One step of dt, the road under the tyre reaching height zr at its end
   * (from where it was at the last step's end, in a straight line: the
   * tyre's load is a small difference of two heights, and holding the road
   * still through the step would lag it by half a step).
   */
  step(dt: number, zr: number, damper: Damper): void {
    const s = this.s;
    const r0 = this.lastRoad ?? zr;
    this.lastRoad = zr;
    const mid = (r0 + zr) / 2;
    const add = (k: number[], h: number): State => ({ zs: s.zs + h * k[0]!, vs: s.vs + h * k[1]!, zu: s.zu + h * k[2]!, vu: s.vu + h * k[3]! });
    const k1 = this.derive(s, r0, damper);
    const k2 = this.derive(add(k1, dt / 2), mid, damper);
    const k3 = this.derive(add(k2, dt / 2), mid, damper);
    const k4 = this.derive(add(k3, dt), zr, damper);
    this.s = {
      zs: s.zs + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      vs: s.vs + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
      zu: s.zu + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
      vu: s.vu + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]),
    };
    this.accel = this.derive(this.s, zr, damper)[1];
    this.load = Math.max(0, (this.p.ms + this.p.mu) * G - this.p.kt * (this.s.zu - zr));
  }
}

/** Running RMS of a signal. */
export class Rms {
  private sum = 0;
  private time = 0;
  peak = 0;

  add(value: number, dt: number): void {
    this.sum += value * value * dt;
    this.time += dt;
    this.peak = Math.max(this.peak, Math.abs(value));
  }

  get value(): number {
    return this.time > 0 ? Math.sqrt(this.sum / this.time) : 0;
  }
}

/** A complex number as [re, im]. */
type Complex = [number, number];
const mul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: Complex, b: Complex): Complex => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const abs = (a: Complex): number => Math.hypot(a[0], a[1]);

/**
 * The passive quarter car's response to a sine road of unit height at f Hz
 * (from the equations above with s = iω):
 *
 *     Zs/Zr = kt (c s + ks) / D,   Zu/Zr = kt (ms s² + c s + ks) / D,
 *     D = (ms s² + c s + ks)(mu s² + c s + ks + kt) − (c s + ks)²
 *
 * Returned as gains: the body's acceleration (m/s² per m of road), the
 * tyre's load (N per m), the suspension's travel (m per m).
 */
export function response(p: Corner, f: number): { body: number; accel: number; load: number; travel: number } {
  const w = 2 * Math.PI * f;
  const s2: Complex = [-w * w, 0];
  const cs: Complex = [0, p.c * w];
  const upper: Complex = [p.ms * s2[0] + p.ks, cs[1]];
  const lower: Complex = [p.mu * s2[0] + p.ks + p.kt, cs[1]];
  const link: Complex = [p.ks, cs[1]];
  const d: Complex = [mul(upper, lower)[0] - mul(link, link)[0], mul(upper, lower)[1] - mul(link, link)[1]];
  const zs = div([p.kt * link[0], p.kt * link[1]], d);
  const zu = div([p.kt * upper[0], p.kt * upper[1]], d);
  return {
    body: abs(zs),
    accel: w * w * abs(zs),
    load: p.kt * abs([zu[0] - 1, zu[1]]),
    travel: abs([zs[0] - zu[0], zs[1] - zu[1]]),
  };
}

/** The undamped natural frequencies (Hz) of the two modes: body bounce and wheel hop. */
export function modes(p: Corner): [number, number] {
  // det([ks − ms w², −ks], [−ks, ks + kt − mu w²]) = 0, a quadratic in w².
  const a = p.ms * p.mu;
  const b = -(p.ms * (p.ks + p.kt) + p.mu * p.ks);
  const c = p.ks * p.kt;
  const root = Math.sqrt(b * b - 4 * a * c);
  return [Math.sqrt((-b - root) / (2 * a)) / (2 * Math.PI), Math.sqrt((-b + root) / (2 * a)) / (2 * Math.PI)];
}
