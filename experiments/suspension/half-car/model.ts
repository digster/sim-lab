// The half car: one side of the car seen from the side, a body that can
// rise (heave) and nod (pitch) on a front and a rear corner, each a spring
// and damper above a wheel on its tyre. The rear wheel meets each bump a
// wheelbase after the front, L / v later.
//
// With the body's height z at its centre of gravity, its pitch θ (nose up)
// and a, b the centre of gravity's distances behind the front axle and
// ahead of the rear, the body's corners are at z + a θ and z − b θ, and
//
//     M z̈ = −Ff − Fr,      I θ̈ = −a Ff + b Fr,
//     muf z̈uf = Ff − kt (zuf − zr(x)),   mur z̈ur = Fr − kt (zur − zr(x − L)),
//
// each corner's force F = k (corner − wheel) + c (its rate). If the pitch
// inertia is I = M a b (a "dynamic index" of 1), the front and rear corners
// move independently, each a quarter car of mass M b / L and M a / L; real
// cars are near that.
//
// Olley's rule (Maurice Olley, Cadillac, 1930s): make the front's ride
// frequency lower than the rear's. The front meets a bump first and starts
// to bounce; the rear, a moment later and faster, catches up, so the two
// move together (bounce, which passengers barely mind) instead of against
// each other (pitch, which they do). Set the rear softer than the front and
// they drift apart: the car pitches.

import type { Params } from "../shared/constants.ts";
import { G } from "../shared/constants.ts";

export interface HalfParams {
  /** Body mass (kg) and pitch inertia (kg m²); front and rear unsprung masses (kg). */
  mass: number;
  inertia: number;
  muf: number;
  mur: number;
  /** Distances (m) of the centre of gravity behind the front axle and ahead of the rear. */
  a: number;
  b: number;
  kf: number;
  kr: number;
  cf: number;
  cr: number;
  kt: number;
}

/**
 * One side of the reference car: 620 kg of body (half of 1400 kg less the
 * wheels), a 1.25 m / 1.35 m split, 40 kg wheels on 200 kN/m tyres; the
 * front and rear corners' ride frequencies and damping ratio as given, and
 * the pitch inertia as a dynamic index times M a b.
 */
export function halfCar(front = 1.1, rear = 1.3, ratio = 0.3, index = 1): HalfParams {
  const mass = 620;
  const a = 1.25;
  const b = 1.35;
  const L = a + b;
  const msf = (mass * b) / L;
  const msr = (mass * a) / L;
  const kf = msf * (2 * Math.PI * front) ** 2;
  const kr = msr * (2 * Math.PI * rear) ** 2;
  return {
    mass,
    inertia: index * mass * a * b,
    muf: 40,
    mur: 40,
    a,
    b,
    kf,
    kr,
    cf: 2 * ratio * Math.sqrt(kf * msf),
    cr: 2 * ratio * Math.sqrt(kr * msr),
    kt: 200000,
  };
}

/** [z, ż, θ, θ̇, zuf, żuf, zur, żur] */
type State = number[];

export class HalfCar {
  readonly p: HalfParams;
  s: State = [0, 0, 0, 0, 0, 0, 0, 0];
  /** The body's vertical and pitch accelerations, and the front and rear corners' (m/s², rad/s²). */
  accel = 0;
  pitchAccel = 0;
  frontAccel = 0;
  rearAccel = 0;

  constructor(p: HalfParams) {
    this.p = p;
  }

  get wheelbase(): number {
    return this.p.a + this.p.b;
  }

  private derive(s: State, front: number, rear: number): State {
    const p = this.p;
    const [z, vz, th, vth, zf, vf, zr, vr] = s as [number, number, number, number, number, number, number, number];
    const Ff = p.kf * (z + p.a * th - zf) + p.cf * (vz + p.a * vth - vf);
    const Fr = p.kr * (z - p.b * th - zr) + p.cr * (vz - p.b * vth - vr);
    // A tyre cannot pull its wheel down: it leaves the road when its load,
    // static (the wheel and its share of the body) and dynamic, would go below zero.
    const L = p.a + p.b;
    const tf = Math.max(-(p.muf + (p.mass * p.b) / L) * G, -p.kt * (zf - front));
    const tr = Math.max(-(p.mur + (p.mass * p.a) / L) * G, -p.kt * (zr - rear));
    return [vz, (-Ff - Fr) / p.mass, vth, (-p.a * Ff + p.b * Fr) / p.inertia, vf, (Ff + tf) / p.muf, vr, (Fr + tr) / p.mur];
  }

  private lastRoads: [number, number] | null = null;

  /** One step, the road at the front and rear wheels reaching these heights at its end (in a straight line from the last step's, as the quarter car's). */
  step(dt: number, front: number, rear: number): void {
    const s = this.s;
    const [f0, r0] = this.lastRoads ?? [front, rear];
    this.lastRoads = [front, rear];
    const fm = (f0 + front) / 2;
    const rm = (r0 + rear) / 2;
    const add = (k: State, h: number): State => s.map((v, i) => v + h * k[i]!);
    const k1 = this.derive(s, f0, r0);
    const k2 = this.derive(add(k1, dt / 2), fm, rm);
    const k3 = this.derive(add(k2, dt / 2), fm, rm);
    const k4 = this.derive(add(k3, dt), front, rear);
    this.s = s.map((v, i) => v + (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
    const d = this.derive(this.s, front, rear);
    this.accel = d[1]!;
    this.pitchAccel = d[3]!;
    this.frontAccel = d[1]! + this.p.a * d[3]!;
    this.rearAccel = d[1]! - this.p.b * d[3]!;
  }
}

/**
 * The body's two modes on its springs (tyres taken as rigid): from
 * det(K − ω² M) = 0 with K = [[kf + kr, a kf − b kr], [a kf − b kr, a² kf + b² kr]]
 * and M = diag(mass, inertia). Returns their frequencies (Hz) and, for
 * each, where its node lies (m ahead of the centre of gravity: far away is
 * bounce, near is pitch).
 */
export function bodyModes(p: HalfParams): { frequency: number; node: number }[] {
  const kf = (p.kf * p.kt) / (p.kf + p.kt);
  const kr = (p.kr * p.kt) / (p.kr + p.kt);
  const k11 = kf + kr;
  const k12 = p.a * kf - p.b * kr;
  const k22 = p.a * p.a * kf + p.b * p.b * kr;
  const A = p.mass * p.inertia;
  const B = -(k11 * p.inertia + k22 * p.mass);
  const C = k11 * k22 - k12 * k12;
  const root = Math.sqrt(B * B - 4 * A * C);
  return [(-B - root) / (2 * A), (-B + root) / (2 * A)].map((w2) => {
    // The mode shape: θ / z = −(k11 − w² M) / k12; the node where z + x θ = 0.
    const ratio = Math.abs(k12) > 1e-9 ? -(k11 - w2 * p.mass) / k12 : 0;
    return { frequency: Math.sqrt(w2) / (2 * Math.PI), node: Math.abs(ratio) > 1e-9 ? -1 / ratio : Number.POSITIVE_INFINITY };
  });
}

export function make(params: Params = {}): HalfCar {
  const front = typeof params.front === "number" ? params.front : 1.1;
  const rear = typeof params.rear === "number" ? params.rear : 1.3;
  const ratio = typeof params.damping === "number" ? params.damping : 0.3;
  const index = typeof params.index === "number" ? params.index : 1;
  return new HalfCar(halfCar(front, rear, ratio, index));
}
