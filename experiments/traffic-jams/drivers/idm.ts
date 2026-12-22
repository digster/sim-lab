// Drivers on a ring, by the intelligent driver model (Treiber, Hennecke and
// Helbing, 2000). Each wants a speed, and a gap to the car ahead that grows
// with speed and with how fast it is closing:
//
//   s* = s0 + v T + v Δv / (2 √(a b)),    dv/dt = a [1 − (v/v0)⁴ − (s*/s)²].
//
// Three kinds share the road. People accelerate gently, look once in a while
// and are never quite right. Cruise control watches all the time and answers
// harder. The "steady" car (Stern and others, 2018) does not close gaps at
// all if it can help it: it drives at the average speed of the last while and
// lets the waves break in the space it keeps.

import { clamp, gaussian, random } from "../shared/kit.ts";

export const CAR = 4.5;
export interface Style {
  /** Wanted speed (m/s), time gap (s), gap at rest (m), acceleration and comfortable braking (m/s²). */
  v0: number;
  T: number;
  s0: number;
  a: number;
  b: number;
}
export const HUMAN: Style = { v0: 11, T: 0.9, s0: 1.8, a: 0.75, b: 2 };
export const CRUISE: Style = { v0: 11, T: 1.1, s0: 2, a: 2.6, b: 2.5 };

export function drive(s: Style, gap: number, opening: number, v: number): number {
  const wanted = s.s0 + Math.max(0, v * s.T - (v * opening) / (2 * Math.sqrt(s.a * s.b)));
  return s.a * (1 - (v / s.v0) ** 4 - (wanted / Math.max(gap, 0.1)) ** 2);
}
/** Speed at which a driver is content with a gap. */
export function content(s: Style, gap: number): number {
  let [lo, hi] = [0, s.v0];
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    if (drive(s, gap, 0, m) > 0) lo = m;
    else hi = m;
  }
  return lo;
}

export type Kind = "person" | "cruise" | "steady";
export class RingRoad {
  readonly length: number;
  readonly count: number;
  x: Float64Array;
  v: Float64Array;
  acc: Float64Array;
  kind: Kind[];
  human: Style;
  cruise: Style;
  /** How far off a person's judgement is just now (m/s²), and how large that gets. */
  private slip: Float64Array;
  carelessness: number;
  /** Seconds each is still held on the brake. */
  brake: Float64Array;
  /** What the steady car remembers of its speed (m/s). */
  private usual: Float64Array;
  time = 0;
  /** Metres driven by all, and fuel burnt (a measure: the energy put in, J per kg). */
  driven = 0;
  energy = 0;
  private rand: () => number;

  constructor(length: number, count: number, kinds: Kind[], human: Style = HUMAN, cruise: Style = CRUISE, carelessness = 0.15, seed = 1) {
    this.length = length;
    this.count = count;
    this.kind = kinds;
    this.human = human;
    this.cruise = cruise;
    this.carelessness = carelessness;
    this.x = Float64Array.from({ length: count }, (_, i) => (i * length) / count);
    const v = content(human, length / count - CAR);
    this.v = new Float64Array(count).fill(v);
    this.acc = new Float64Array(count);
    this.slip = new Float64Array(count);
    this.brake = new Float64Array(count);
    this.usual = new Float64Array(count).fill(v);
    this.rand = random(seed);
  }
  gap(i: number): number {
    const next = (i + 1) % this.count;
    let d = this.x[next]! - this.x[i]!;
    if (d <= 0) d += this.length;
    return (this.count === 1 ? this.length : d) - CAR;
  }
  step(dt: number): void {
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const v = this.v[i]!;
      const gap = this.gap(i);
      const opening = this.v[next]! - v;
      let a: number;
      if (this.kind[i] === "steady") {
        // Its usual speed, a little more if the road ahead has opened up; never closer than is safe.
        this.usual[i]! += ((v - this.usual[i]!) * dt) / 25;
        const room = clamp((gap - 9) / 22, 0, 1);
        const aim = this.usual[i]! + 0.9 * room;
        a = Math.min(clamp((aim - v) * 0.8, -1.5, 1), drive(this.cruise, gap, opening, v));
      } else if (this.kind[i] === "cruise") a = drive(this.cruise, gap, opening, v);
      else {
        // A person's error drifts: it is forgotten over about two seconds.
        this.slip[i]! += (-this.slip[i]! * dt) / 2 + this.carelessness * Math.sqrt(dt) * gaussian(this.rand);
        a = drive(this.human, gap, opening, v) + this.slip[i]! * Math.min(1, v / 2);
      }
      if (this.brake[i]! > 0) {
        this.brake[i]! -= dt;
        a = Math.min(a, -4);
      }
      // No brake beats this, and no one drives backwards.
      this.acc[i] = Math.max(a, -8);
    }
    for (let i = 0; i < n; i++) {
      const was = this.v[i]!;
      const v = Math.max(0, was + this.acc[i]! * dt);
      this.v[i] = v;
      this.x[i] = (this.x[i]! + v * dt) % this.length;
      this.driven += v * dt;
      // Energy to speed up, and to roll and push air; braking gives nothing back.
      this.energy += Math.max(0, this.acc[i]! + 0.15 + 0.0004 * v * v) * v * dt;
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
/** Which cars are which: `cruise` of them spread evenly among the rest, and perhaps one steady one. */
export function kinds(count: number, cruise: number, steady: boolean): Kind[] {
  const out: Kind[] = Array.from({ length: count }, (_, i) => (Math.floor(((i + 1) * cruise) / count) > Math.floor((i * cruise) / count) ? "cruise" : "person"));
  if (steady) out[0] = "steady";
  return out;
}
