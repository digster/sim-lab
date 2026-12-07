// The full car: the body (heave z, pitch θ nose up, roll φ left side up)
// on four corners, each a spring and damper above a wheel on its tyre, with
// an anti-roll bar across each axle. The car follows the road's centre line
// at a set speed (no tyre slip: this is the ride, not the handling), so a
// bend of curvature κ pushes the body outwards with a lateral acceleration
// ay = v² κ, felt as a roll moment about the roll axis (taken at ground
// level, the centre of gravity h above it).
//
// Each corner i, at (xi, yi) from the centre of gravity (x forward, y
// left), sees the body at zi = z + xi θ + yi φ. Its suspension force is
// Fi = ki (zi − zui) + ci (żi − żui), and the anti-roll bar adds
// kbar ((zL − zuL) − (zR − zuR)) to the left corner and takes it from the
// right: it resists only the two sides moving apart.
//
//     M z̈ = −Σ Fi
//     Iθ θ̈ = −Σ xi Fi
//     Iφ φ̈ = −Σ yi Fi + M h (ay + g φ)
//     mu z̈ui = Fi − kt (zui − road)
//
// (g φ: a rolled body's centre of gravity has moved sideways over the roll
// axis, so its weight adds to the roll.) In a steady bend that gives
//
//     φ = M h ay / (Kφ − M g h),   Kφ = Σ axles (Ks Kt) / (Ks + Kt),
//     Ks = k t² / 2 + kbar t²,  Kt = kt t² / 2
//
// with t the track: the springs, bars and tyres resist roll in series.

import { G, type Params } from "../shared/constants.ts";

export interface FullParams {
  /** Body mass (kg), pitch and roll inertia (kg m²), unsprung mass per corner (kg). */
  mass: number;
  pitchInertia: number;
  rollInertia: number;
  mu: number;
  /** Centre of gravity: behind the front axle (a), ahead of the rear (b), above the roll axis (h); track (m). */
  a: number;
  b: number;
  h: number;
  track: number;
  /** Spring rates and dampers per corner, front and rear (N/m, N s/m); anti-roll bars (N/m at the wheels); tyres (N/m). */
  kf: number;
  kr: number;
  cf: number;
  cr: number;
  barFront: number;
  barRear: number;
  kt: number;
}

/**
 * The reference car: 1240 kg of body (1400 kg less four 40 kg wheels), a
 * 1.25 / 1.35 m split, 1.55 m track, its centre of gravity 0.5 m above the
 * roll axis; ride frequencies of 1.2 Hz front and 1.35 Hz rear (Olley), ζ
 * as given; anti-roll bars in N/m of wheel travel.
 */
export function fullCar(barFront = 15000, barRear = 5000, ratio = 0.3): FullParams {
  const mass = 1240;
  const a = 1.25;
  const b = 1.35;
  const L = a + b;
  const front = (mass * b) / L / 2;
  const rear = (mass * a) / L / 2;
  const kf = front * (2 * Math.PI * 1.2) ** 2;
  const kr = rear * (2 * Math.PI * 1.35) ** 2;
  return {
    mass,
    pitchInertia: mass * a * b,
    rollInertia: 450,
    mu: 40,
    a,
    b,
    h: 0.5,
    track: 1.55,
    kf,
    kr,
    cf: 2 * ratio * Math.sqrt(kf * front),
    cr: 2 * ratio * Math.sqrt(kr * rear),
    barFront,
    barRear,
    kt: 200000,
  };
}

/** Each axle's roll stiffness (N m/rad): springs and bar, in series with the tyres. */
export function rollStiffness(p: FullParams): { front: number; rear: number; total: number } {
  const t2 = p.track * p.track;
  const tyres = (p.kt * t2) / 2;
  const axle = (k: number, bar: number): number => {
    const s = (k * t2) / 2 + bar * t2;
    return (s * tyres) / (s + tyres);
  };
  const front = axle(p.kf, p.barFront);
  const rear = axle(p.kr, p.barRear);
  return { front, rear, total: front + rear };
}

/** The steady roll angle (rad) at a lateral acceleration (m/s²). */
export function steadyRoll(p: FullParams, ay: number): number {
  return (p.mass * p.h * ay) / (rollStiffness(p).total - p.mass * G * p.h);
}

/** Corners: front left, front right, rear left, rear right, as [x, y] from the centre of gravity. */
export function corners(p: FullParams): [number, number][] {
  return [
    [p.a, p.track / 2],
    [p.a, -p.track / 2],
    [-p.b, p.track / 2],
    [-p.b, -p.track / 2],
  ];
}

/** [z, ż, θ, θ̇, φ, φ̇, zu ×4, żu ×4] */
type State = number[];

export class FullCar {
  readonly p: FullParams;
  s: State = new Array(14).fill(0);
  /** Each tyre's load (N), static included, after the last step. */
  loads = [0, 0, 0, 0];

  constructor(p: FullParams) {
    this.p = p;
    this.loads = corners(p).map(([x]) => ((p.mass * (x > 0 ? p.b : p.a)) / (p.a + p.b) / 2 + p.mu) * G);
  }

  private derive(s: State, roads: number[], ay: number): State {
    const p = this.p;
    const [z, vz, th, vth, ph, vph] = s as [number, number, number, number, number, number];
    const at = corners(p);
    const travel: number[] = [];
    const rate: number[] = [];
    at.forEach(([x, y], i) => {
      travel.push(z + x * th + y * ph - s[6 + i]!);
      rate.push(vz + x * vth + y * vph - s[10 + i]!);
    });
    const F = at.map(([x], i) => (x > 0 ? p.kf : p.kr) * travel[i]! + (x > 0 ? p.cf : p.cr) * rate[i]!);
    // The bars: the left corner pushed by the difference, the right pulled.
    const front = p.barFront * (travel[0]! - travel[1]!);
    const rear = p.barRear * (travel[2]! - travel[3]!);
    F[0] = F[0]! + front;
    F[1] = F[1]! - front;
    F[2] = F[2]! + rear;
    F[3] = F[3]! - rear;
    let fz = 0;
    let mth = 0;
    let mph = 0;
    at.forEach(([x, y], i) => {
      fz -= F[i]!;
      mth -= x * F[i]!;
      mph -= y * F[i]!;
    });
    mph += p.mass * p.h * (ay + G * ph);
    const out: State = [vz, fz / p.mass, vth, mth / p.pitchInertia, vph, mph / p.rollInertia];
    const L = p.a + p.b;
    at.forEach(([x], i) => {
      // A tyre cannot pull its wheel down: it leaves the road at zero load.
      const still = ((p.mass * (x > 0 ? p.b : p.a)) / L / 2 + p.mu) * G;
      const tyre = Math.max(-still, -p.kt * (s[6 + i]! - roads[i]!));
      out[6 + i] = s[10 + i]!;
      out[10 + i] = (F[i]! + tyre) / p.mu;
    });
    // Reorder: positions then speeds for the wheels, as the state keeps them.
    return [...out.slice(0, 6), out[6]!, out[7]!, out[8]!, out[9]!, out[10]!, out[11]!, out[12]!, out[13]!];
  }

  private lastRoads: number[] | null = null;

  /**
   * One step, the road under each wheel reaching these heights at its end
   * (in a straight line from the last step's, as the quarter car's), with
   * the lateral acceleration (m/s², + to the left).
   */
  step(dt: number, roads: number[], ay: number): void {
    const s = this.s;
    const r0 = this.lastRoads ?? roads;
    this.lastRoads = roads.slice();
    const mid = roads.map((r, i) => (r0[i]! + r) / 2);
    const add = (k: State, h: number): State => s.map((v, i) => v + h * k[i]!);
    const k1 = this.derive(s, r0, ay);
    const k2 = this.derive(add(k1, dt / 2), mid, ay);
    const k3 = this.derive(add(k2, dt / 2), mid, ay);
    const k4 = this.derive(add(k3, dt), roads, ay);
    this.s = s.map((v, i) => v + (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
    const p = this.p;
    const L = p.a + p.b;
    this.loads = corners(p).map(([x], i) => Math.max(0, ((p.mass * (x > 0 ? p.b : p.a)) / L / 2 + p.mu) * G - p.kt * (this.s[6 + i]! - roads[i]!)));
  }
}

/**
 * A road: its centre line's curvature (1/m) and its height (m) at a distance
 * along it and an offset across it (+ left), and the scene's length (m).
 */
export interface Road {
  name: string;
  curvature(s: number): number;
  height(s: number, n: number): number;
  length: number;
}

export const SCENES = ["Twisting road", "Steady bend", "Bumps on one side"];

function smooth(x: number, a: number, b: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Bends left and right every 120 m (radius down to 70 m), over long crests and dips and a few bumps. */
export function twisting(): Road {
  return {
    name: "Twisting road",
    curvature: (s) => (s < 40 ? 0 : (Math.sin((2 * Math.PI * (s - 40)) / 240) / 70) * smooth(s, 40, 80)),
    height: (s, n) => {
      let h = 0.25 * Math.sin((2 * Math.PI * s) / 90) * smooth(s, 20, 60) + 0.015 * Math.sin((2 * Math.PI * s) / 11 + 0.1 * n);
      // Patched tarmac: a bump across the road every 70 m.
      const k = ((s % 70) + 70) % 70;
      if (s > 50 && k > 30 && k < 30.8) h += 0.03 * Math.sin((Math.PI * (k - 30)) / 0.8);
      return h;
    },
    length: 1000,
  };
}

/** Straight, then a 60 m bend to the left held for 150 m, then straight. */
export function bend(): Road {
  return {
    name: "Steady bend",
    curvature: (s) => (1 / 60) * smooth(s, 40, 70) * (1 - smooth(s, 220, 250)),
    height: () => 0,
    length: 320,
  };
}

/** Straight, with half-sine bumps 5 cm high under the left wheels only, every 25 m. */
export function oneSided(): Road {
  return {
    name: "Bumps on one side",
    curvature: () => 0,
    height: (s, n) => {
      if (n < 0.2 || s < 30) return 0;
      const k = s % 25;
      return k < 0.8 ? 0.05 * Math.sin((Math.PI * k) / 0.8) : 0;
    },
    length: 300,
  };
}

export function roadFor(scene: unknown): Road {
  return scene === "Steady bend" ? bend() : scene === "Bumps on one side" ? oneSided() : twisting();
}

export function make(params: Params = {}): FullCar {
  const front = typeof params.barFront === "number" ? params.barFront * 1000 : 15000;
  const rear = typeof params.barRear === "number" ? params.barRear * 1000 : 5000;
  const ratio = typeof params.damping === "number" ? params.damping : 0.3;
  return new FullCar(fullCar(front, rear, ratio));
}
