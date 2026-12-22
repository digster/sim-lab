// A long round bar cooling in a bath: heat, structure and stress together.
//
// Everything depends on the distance from the middle only, so the bar is a
// row of thin rings. Heat soaks out through them; each ring shrinks as it
// cools, and the ones outside shrink first. What cannot fit is stressed, and
// hot metal is soft, so it gives way: by the time the bar is cold its rings
// no longer fit together without strain.
//
// Steel adds a twist. Above about 750 °C its atoms are packed one way
// (austenite) and below it another, a little looser. Cooled slowly it changes
// over in good time (pearlite); cooled fast it cannot, and snaps over all at
// once near 300 °C into martensite: very hard, and bigger. So each ring first
// shrinks, then swells.

import { clamp, smoothstep } from "../shared/kit.ts";

export const RINGS = 40;
const N = RINGS;

export interface Steel {
  /** Whether it changes structure at all, how long it takes to at its quickest (s), and where martensite starts (°C). */
  changes: boolean;
  patience: number;
  starts: number;
}
export const STEELS: Record<string, Steel> = {
  "Stainless (never changes)": { changes: false, patience: 1, starts: -200 },
  "Plain carbon steel": { changes: true, patience: 7, starts: 340 },
  "Alloy steel": { changes: true, patience: 120, starts: 320 },
};
/** Watts taken from a square metre for each degree the surface is hotter than the bath. */
export const BATHS: Record<string, (t: number) => number> = {
  // Stirred water: first steam gets in the way, then it boils against the bar, then only washes it.
  Water: (t) => 4500 + 11000 * Math.exp(-(((t - 280) / 190) ** 2)),
  Oil: (t) => 350 + 2400 * Math.exp(-(((t - 480) / 90) ** 2)),
  Air: (t) => 12 + (0.85 * 5.67e-8 * ((t + 273) ** 4 - 293 ** 4)) / Math.max(t - 20, 1),
  "Air blast": (t) => 150 + (0.85 * 5.67e-8 * ((t + 273) ** 4 - 293 ** 4)) / Math.max(t - 20, 1),
};

const DENSITY = 7800;
const CONDUCTS = 28;
const POISSON = 0.3;
const young = (t: number): number => 210e9 * clamp(1.03 - 0.62 * (t / 850) ** 1.6, 0.3, 1);
/** Yield stress of each structure (Pa). Martensite gives way when it is warmed again: tempering. */
const yields = {
  austenite: (t: number) => 25e6 + 190e6 * Math.exp(-t / 420),
  pearlite: (t: number) => 30e6 + 390e6 / (1 + Math.exp((t - 520) / 70)),
  martensite: (t: number) => 60e6 + 1400e6 / (1 + Math.exp((t - 430) / 75)),
};

export class Round {
  readonly radius: number;
  readonly steel: Steel;
  readonly bath: (t: number) => number;
  readonly step: number;
  /** Per ring: temperature (°C), shares of pearlite and martensite. */
  hot = new Float64Array(N);
  pearlite = new Float64Array(N);
  martensite = new Float64Array(N);
  /** Lasting stretch: outwards, round, along; and the stresses (Pa). */
  lasting = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
  worked = new Float64Array(N);
  /** The hottest each ring has been in the tempering oven (°C). */
  tempered = new Float64Array(N);
  stress = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
  /** How far each ring boundary has moved out (m), and the stretch along the bar. */
  private u = new Float64Array(N + 1);
  private along = 0;
  time = 0;
  /** Temperature aimed at when it is warmed again. */
  oven: number | null = null;

  constructor(diameter: number, from: number, steel: Steel, bath: (t: number) => number) {
    this.radius = diameter / 2;
    this.step = this.radius / N;
    this.steel = steel;
    this.bath = bath;
    this.hot.fill(from);
    if (from < 760 && steel.changes) this.pearlite.fill(1);
    // Stress-free as it comes from the furnace.
    this.natural0 = this.natural(0);
    this.along = 0;
  }
  private natural0: number;
  /** How long a metre of this ring would like to be, less a metre: heat, and the change of structure. */
  private natural(i: number): number {
    const t = this.hot[i]! - 20;
    const p = this.pearlite[i]!;
    const m = this.martensite[i]!;
    return (1 - p - m) * (22e-6 * t - 0.0095) + p * 13.5e-6 * t + m * (11.5e-6 * t + 0.0025);
  }
  middle(i: number): number {
    return (i + 0.5) * this.step;
  }
  /** Vickers hardness, by mixture; tempering takes the edge off martensite's. */
  hardness(i: number): number {
    const p = this.pearlite[i]!;
    const m = this.martensite[i]!;
    return 170 * (1 - p - m) + 230 * p + (230 + 410 * this.softness(i)) * m;
  }
  /** Share of martensite's extra hardness that tempering has left. */
  private softness(i: number): number {
    return 1 - smoothstep(120, 700, this.tempered[i]!);
  }

  /** The step (s) that cools no ring by more than so many degrees. */
  pace(degrees: number): number {
    const h = this.step;
    let most = 1e-9;
    const c = this.capacity(N - 1) * DENSITY;
    for (let i = 0; i < N; i++) {
      const r = this.middle(i);
      const a = i > 0 ? (i * h * (this.hot[i - 1]! - this.hot[i]!)) / h : 0;
      const b = i < N - 1 ? ((i + 1) * h * (this.hot[i + 1]! - this.hot[i]!)) / h : (-this.radius * this.loss()) / CONDUCTS;
      most = Math.max(most, Math.abs((CONDUCTS * (a + b)) / (r * h * c)));
    }
    return clamp(degrees / most, 0.0005, 60);
  }
  private loss(): number {
    const t = this.hot[N - 1]!;
    return this.oven !== null ? 60 * (t - this.oven) : this.bath(t) * (t - 20);
  }
  private capacity(i: number): number {
    return 500 + 0.25 * Math.min(this.hot[i]!, 700);
  }

  /** `dt` seconds: heat, then structure, then the stresses that make it all fit. */
  cool(dt: number): void {
    this.time += dt;
    // Heat through the rings, all solved at once (backward Euler, a tridiagonal row).
    const h = this.step;
    const lower = new Float64Array(N);
    const main = new Float64Array(N);
    const upper = new Float64Array(N);
    const right = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const c = (DENSITY * this.capacity(i) * this.middle(i) * h) / dt;
      const a = i > 0 ? (CONDUCTS * i * h) / h : 0;
      const b = i < N - 1 ? (CONDUCTS * (i + 1) * h) / h : 0;
      lower[i] = -a;
      upper[i] = -b;
      main[i] = c + a + b;
      right[i] = c * this.hot[i]!;
    }
    const surface = this.hot[N - 1]!;
    const air = this.oven ?? 20;
    const film = Math.abs(surface - air) > 0.01 ? this.loss() / (surface - air) : 0;
    main[N - 1]! += film * this.radius;
    right[N - 1]! += film * this.radius * air;
    for (let i = 1; i < N; i++) {
      const m = lower[i]! / main[i - 1]!;
      main[i]! -= m * upper[i - 1]!;
      right[i]! -= m * right[i - 1]!;
    }
    this.hot[N - 1] = right[N - 1]! / main[N - 1]!;
    for (let i = N - 2; i >= 0; i--) this.hot[i] = (right[i]! - upper[i]! * this.hot[i + 1]!) / main[i]!;

    if (this.steel.changes) {
      for (let i = 0; i < N; i++) {
        const t = this.hot[i]!;
        const left = 1 - this.pearlite[i]! - this.martensite[i]!;
        let change = 0;
        if (left > 1e-6 && t < 740 && t > this.steel.starts) {
          // Quickest near 560 °C: hotter it has little reason to change, colder the atoms are too slow.
          const rate = (3 / this.steel.patience) * Math.exp(-(((t - 560) / 75) ** 2));
          // It gives off heat as it does, which holds it back: no more in one step than warms it by 8 °C.
          const turned = Math.min(left * (1 - Math.exp(-rate * dt)), (8 * this.capacity(i)) / 75000);
          this.pearlite[i]! += turned;
          change += turned;
          this.hot[i]! += (turned * 75000) / this.capacity(i);
        }
        if (t < this.steel.starts) {
          // Martensite does not take time, only cold (Koistinen and Marburger, 1959).
          const should = (1 - this.pearlite[i]!) * (1 - Math.exp(-0.011 * (this.steel.starts - t)));
          if (should > this.martensite[i]!) {
            change += should - this.martensite[i]!;
            this.martensite[i] = should;
          }
        }
        // Metal that is changing over is easily pushed out of shape (Greenwood and Johnson, 1965).
        if (change > 0) {
          const [a, b, c] = [this.stress[0]![i]!, this.stress[1]![i]!, this.stress[2]![i]!];
          const mean = (a + b + c) / 3;
          const k = 3 * 5e-11 * left * change;
          this.lasting[0]![i]! += k * (a - mean);
          this.lasting[1]![i]! += k * (b - mean);
          this.lasting[2]![i]! += k * (c - mean);
        }
      }
    }
    this.fit();
  }

  /** What a ring can bear. An hour in the oven is long enough to creep, so there it bears less the hotter it is. */
  private strength(i: number): number {
    const t = this.hot[i]!;
    if (this.oven !== null) this.tempered[i] = Math.max(this.tempered[i]!, t);
    const creep = this.oven !== null ? 1 - 0.85 * smoothstep(220, 640, t) : 1;
    const p = this.pearlite[i]!;
    const m = this.martensite[i]!;
    return creep * ((1 - p - m) * yields.austenite(t) + p * yields.pearlite(t) + m * yields.martensite(t) * (this.softness(i) * 0.6 + 0.4));
  }

  /**
   * Finds how far every ring moves so that they fit and nothing is left
   * pushing (Newton's method on ring boundaries and the length along). Each
   * ring's stress is what its stretch asks for, cut back to what it can bear.
   */
  private fit(): void {
    const size = N + 1; // boundaries 1…N, and the stretch along
    const h = this.step;
    const natural = Array.from({ length: N }, (_, i) => this.natural(i) - this.natural0);
    const E = Array.from(this.hot, young);
    const Y = Array.from({ length: N }, (_, i) => this.strength(i));
    const A = Array.from({ length: size }, () => new Float64Array(size));
    const b = new Float64Array(size);
    for (let round = 0; round < 12; round++) {
      A.forEach((row) => row.fill(0));
      b.fill(0);
      let force = 0;
      for (let i = 0; i < N; i++) {
        const r = this.middle(i);
        // How the ring's three stretches come from its two edges and the length.
        const B = [
          [-1 / h, 1 / h, 0],
          [0.5 / r, 0.5 / r, 0],
          [0, 0, 1],
        ];
        const [s, D] = this.bear(i, E[i]!, Y[i]!, natural[i]!, false);
        const w = r * h;
        const ids = [i - 1, i, N]; // boundary 0 is the middle and stays
        for (let a = 0; a < 3; a++) {
          if (ids[a]! < 0) continue;
          let f = 0;
          for (let k = 0; k < 3; k++) f += B[k]![a]! * s[k]!;
          b[ids[a]!]! -= f * w;
          for (let c = 0; c < 3; c++) {
            if (ids[c]! < 0) continue;
            let v = 0;
            for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) v += B[k]![a]! * D[k]![l]! * B[l]![c]!;
            A[ids[a]!]![ids[c]!]! += v * w;
          }
        }
        force += Math.abs(s[2]!) * w;
      }
      const off = Math.max(...b.map(Math.abs));
      solve(A, b);
      for (let i = 1; i <= N; i++) this.u[i]! += b[i - 1]!;
      this.along += b[N]!;
      if (off < 1e-7 * (force + 1) && round > 0) break;
    }
    for (let i = 0; i < N; i++) this.bear(i, E[i]!, Y[i]!, natural[i]!, true);
  }

  /** A ring's stresses at the present shape, and how they change with its stretches. */
  private bear(i: number, E: number, Y: number, natural: number, keep: boolean): [number[], number[][]] {
    const h = this.step;
    const r = this.middle(i);
    const e = [(this.u[i + 1]! - this.u[i]!) / h, (this.u[i + 1]! + this.u[i]!) / 2 / r, this.along].map((v, k) => v - natural - this.lasting[k]![i]!);
    const G = E / (2 * (1 + POISSON));
    const K = E / (3 * (1 - 2 * POISSON));
    const tr = e[0]! + e[1]! + e[2]!;
    const dev = e.map((v) => 2 * G * (v - tr / 3));
    const q = Math.sqrt(1.5 * (dev[0]! ** 2 + dev[1]! ** 2 + dev[2]! ** 2));
    const H = 0.004 * E;
    const bears = Y + H * Math.min(this.worked[i]!, 0.1);
    let cut = 1;
    let D: number[][];
    if (q > bears) {
      const flow = (q - bears) / (3 * G + H);
      cut = 1 - (3 * G * flow) / q;
      const n = dev.map((v) => v / q);
      // The consistent slope (Simo and Taylor, 1985): it keeps Newton's method quick.
      const last = 9 * G * G * (flow / q - 1 / (3 * G + H));
      D = [0, 1, 2].map((a) => [0, 1, 2].map((b) => K + 2 * G * cut * ((a === b ? 1 : 0) - 1 / 3) + last * n[a]! * n[b]!));
      if (keep) {
        for (let k = 0; k < 3; k++) this.lasting[k]![i]! += (1.5 * flow * dev[k]!) / q;
        this.worked[i]! += flow;
      }
    } else D = [0, 1, 2].map((a) => [0, 1, 2].map((b) => K + 2 * G * ((a === b ? 1 : 0) - 1 / 3)));
    const s = dev.map((v) => v * cut + K * tr);
    if (keep) for (let k = 0; k < 3; k++) this.stress[k]![i] = s[k]!;
    return [s, D];
  }
}

/** Gaussian elimination; the answer is left in b. The matrix is symmetric and positive, so no pivots are needed. */
function solve(A: Float64Array[], b: Float64Array): void {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    const row = A[i]!;
    for (let k = i + 1; k < n; k++) {
      const m = A[k]![i]! / row[i]!;
      if (m === 0) continue;
      const other = A[k]!;
      for (let j = i; j < n; j++) other[j]! -= m * row[j]!;
      b[k]! -= m * b[i]!;
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let j = i + 1; j < n; j++) s -= A[i]![j]! * b[j]!;
    b[i] = s / A[i]![i]!;
  }
}
