// A star of gas, and a black hole to pass.
//
// The star is some hundreds of blobs of gas that spread over their neighbours
// (smoothed particles, as in Fluid Simulation), pull on each other, every one on every
// one, and push where they crowd. Alone it hangs together in balance. The hole
// pulls on the star's near side more than on its far side, and at a certain
// distance that difference beats the star's own hold on itself.
//
// Units: the star's mass and radius, and G = 1. Then the star takes about one
// unit of time to notice that something is wrong with it.

import { random } from "../shared/kit.ts";

/** Pressure is PUSH × density^(5/3): what holds up a star of one mass and one radius (a polytrope of index 3/2). */
const PUSH = 0.4242;
const GAMMA = 5 / 3;

export class Star {
  readonly n: number;
  readonly x: Float64Array;
  readonly v: Float64Array;
  readonly a: Float64Array;
  /** Density, and how far each blob spreads. */
  readonly rho: Float64Array;
  readonly h: Float64Array;
  /** Mass of the hole, in stars; it stands at the origin. */
  hole = 0;
  /** Those too near the hole ever to come back. */
  readonly eaten: Uint8Array;
  swallowed = 0;
  t = 0;
  private near: Int32Array<ArrayBuffer> = new Int32Array(1 << 17);
  private far: Float64Array<ArrayBuffer> = new Float64Array(1 << 16);
  /** Pairs near enough to push each other. */
  pairs = 0;

  constructor(n: number, seed: number) {
    this.n = n;
    this.x = new Float64Array(3 * n);
    this.v = new Float64Array(3 * n);
    this.a = new Float64Array(3 * n);
    this.rho = new Float64Array(n).fill(0.24);
    this.h = new Float64Array(n);
    this.eaten = new Uint8Array(n);
    this.sum = new Float64Array(n);
    // Shells of equal mass, by how mass is spread in such a star, and on each shell places as even as a sunflower's seeds.
    const inside = polytrope();
    const rand = random(seed);
    for (let i = 0; i < n; i++) {
      const r = inside((i + 0.5) / n);
      const z = 1 - (2 * ((i * 0.6180339887) % 1));
      const turn = i * 2.399963 + 6.28 * rand();
      const s = Math.sqrt(1 - z * z);
      this.x.set([r * s * Math.cos(turn), r * s * Math.sin(turn), r * z], 3 * i);
      this.h[i] = 1.2 * Math.cbrt(1 / n / 0.24);
    }
    this.pull();
  }
  /** How everything is pulled and pushed where it is now. */
  pull(): void {
    const { n, x, v, a, rho, h, eaten } = this;
    const m = 1 / n;
    a.fill(0);
    const sum = this.sum;
    sum.fill(0);
    let pairs = 0;
    // First time through all pairs: gravity, and who is near whom.
    for (let i = 0; i < n; i++) {
      if (eaten[i]) continue;
      const xi = x[3 * i]!;
      const yi = x[3 * i + 1]!;
      const zi = x[3 * i + 2]!;
      const hi = h[i]!;
      sum[i]! += m * kernel(0, hi);
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let j = i + 1; j < n; j++) {
        const dx = x[3 * j]! - xi;
        const dy = x[3 * j + 1]! - yi;
        const dz = x[3 * j + 2]! - zi;
        const d2 = dx * dx + dy * dy + dz * dz;
        const s = 0.5 * (hi + h[j]!);
        // Within each other blobs pull less: the mass of one lies all round the other.
        const e2 = d2 + 0.16 * s * s;
        const f = m / (e2 * Math.sqrt(e2));
        ax += f * dx;
        ay += f * dy;
        az += f * dz;
        a[3 * j]! -= f * dx;
        a[3 * j + 1]! -= f * dy;
        a[3 * j + 2]! -= f * dz;
        if (d2 < 4 * s * s) {
          if (pairs === this.far.length) this.grow();
          const d = Math.sqrt(d2);
          this.near[2 * pairs] = i;
          this.near[2 * pairs + 1] = j;
          this.far[pairs++] = d;
          sum[i]! += m * kernel(d, s);
          sum[j]! += m * kernel(d, s);
        }
      }
      a[3 * i]! += ax;
      a[3 * i + 1]! += ay;
      a[3 * i + 2]! += az;
    }
    this.pairs = pairs;
    for (let i = 0; i < n; i++) rho[i] = Math.max(sum[i]!, 1e-9);
    // Second time, only the near ones: pressure, and friction where they run into each other.
    for (let k = 0; k < pairs; k++) {
      const i = this.near[2 * k]!;
      const j = this.near[2 * k + 1]!;
      const d = this.far[k]!;
      if (d < 1e-9 || eaten[j]) continue;
      const s = 0.5 * (h[i]! + h[j]!);
      const ri = rho[i]!;
      const rj = rho[j]!;
      const ci = Math.cbrt(ri);
      const cj = Math.cbrt(rj);
      const dx = x[3 * j]! - x[3 * i]!;
      const dy = x[3 * j + 1]! - x[3 * i + 1]!;
      const dz = x[3 * j + 2]! - x[3 * i + 2]!;
      const meet = (v[3 * j]! - v[3 * i]!) * dx + (v[3 * j + 1]! - v[3 * i + 1]!) * dy + (v[3 * j + 2]! - v[3 * i + 2]!) * dz;
      let rub = 0;
      if (meet < 0) {
        const mu = (s * meet) / (d * d + 0.01 * s * s);
        const c = 0.5 * Math.sqrt(GAMMA * PUSH) * (ci + cj);
        rub = (-0.8 * c * mu + 1.6 * mu * mu) / (0.5 * (ri + rj));
      }
      // P / rho^2 is PUSH * rho^(-1/3).
      const f = (m * (PUSH / ci + PUSH / cj + rub) * slope(d, s)) / d;
      a[3 * i]! += f * dx;
      a[3 * i + 1]! += f * dy;
      a[3 * i + 2]! += f * dz;
      a[3 * j]! -= f * dx;
      a[3 * j + 1]! -= f * dy;
      a[3 * j + 2]! -= f * dz;
    }
    if (this.hole > 0) for (let i = 0; i < n; i++) {
      const k = 3 * i;
      const d2 = x[k]! ** 2 + x[k + 1]! ** 2 + x[k + 2]! ** 2;
      const f = this.hole / (d2 * Math.sqrt(d2) + 1e-12);
      a[k]! -= f * x[k]!;
      a[k + 1]! -= f * x[k + 1]!;
      a[k + 2]! -= f * x[k + 2]!;
    }
  }
  private readonly sum: Float64Array;
  private grow(): void {
    const near = new Int32Array(this.near.length * 2);
    near.set(this.near);
    this.near = near;
    const far = new Float64Array(this.far.length * 2);
    far.set(this.far);
    this.far = far;
  }
  /** The longest step that is safe now: no wave may cross a blob within it, and nothing fall far. */
  safe(): number {
    let least = 0.05;
    const { a, h, rho } = this;
    for (let i = 0; i < this.n; i++) {
      if (this.eaten[i]) continue;
      const c = Math.sqrt(GAMMA * PUSH) * Math.cbrt(rho[i]!);
      const f = Math.sqrt(a[3 * i]! ** 2 + a[3 * i + 1]! ** 2 + a[3 * i + 2]! ** 2);
      least = Math.min(least, (0.28 * h[i]!) / c, 0.28 * Math.sqrt(h[i]! / f));
    }
    return least;
  }
  /** Leapfrog. `calm`: how much of all motion is taken out (while the star settles). */
  step(dt: number, calm = 0): void {
    const { x, v, a, h, rho, n, eaten } = this;
    for (let i = 0; i < 3 * n; i++) {
      v[i]! += 0.5 * dt * a[i]!;
      x[i]! += dt * v[i]!;
    }
    // Each spreads so far that it reaches about fifty others.
    for (let i = 0; i < n; i++) h[i] = 0.5 * h[i]! + 0.5 * Math.min(1.25 * Math.cbrt(1 / n / rho[i]!), 3);
    this.pull();
    const keep = Math.exp(-calm * dt);
    for (let i = 0; i < 3 * n; i++) v[i] = (v[i]! + 0.5 * dt * a[i]!) * keep;
    this.t += dt;
    if (this.hole > 0) for (let i = 0; i < n; i++) {
      if (eaten[i] || x[3 * i]! ** 2 + x[3 * i + 1]! ** 2 + x[3 * i + 2]! ** 2 > this.mouth ** 2) continue;
      // Swallowed: far away it no longer matters to anyone.
      eaten[i] = 1;
      this.swallowed++;
      x.set([1e6 + i, 0, 0], 3 * i);
      v.fill(0, 3 * i, 3 * i + 3);
    }
  }
  /** Nearer to the hole than this nothing comes back. */
  mouth = 0;
  /** Distance at which the hole's pull across the star equals the star's own. */
  get reach(): number {
    return Math.cbrt(this.hole);
  }
  /** Sends the star towards a hole `times` as heavy, on a path that just escapes, to come as near as `reach / deep`. */
  send(times: number, deep: number, from = 4): void {
    this.hole = times;
    const rp = this.reach / deep;
    this.mouth = Math.min(0.12 * rp, 0.8);
    const r = Math.max(from * this.reach, 1.5 * rp);
    // A parabola: r = 2 rp / (1 + cos f), coming in.
    const f = -Math.acos(Math.min(1, (2 * rp) / r - 1));
    const l = Math.sqrt(2 * times * rp);
    const [px, py] = [r * Math.cos(f), r * Math.sin(f)];
    const [vr, vt] = [(times / l) * Math.sin(f), l / r];
    for (let i = 0; i < this.n; i++) {
      this.x[3 * i]! += px;
      this.x[3 * i + 1]! += py;
      this.v[3 * i]! += vr * Math.cos(f) - vt * Math.sin(f);
      this.v[3 * i + 1]! += vr * Math.sin(f) + vt * Math.cos(f);
    }
    this.t = 0;
    this.pull();
  }
  /** Energy towards the hole of each blob, per mass: below 0 it will come back. */
  bound(i: number): number {
    const k = 3 * i;
    return 0.5 * (this.v[k]! ** 2 + this.v[k + 1]! ** 2 + this.v[k + 2]! ** 2) - this.hole / Math.hypot(this.x[k]!, this.x[k + 1]!, this.x[k + 2]!);
  }
  /**
   * Which blobs still hold together as a star: begin with the densest, and keep, again
   * and again, those too slow to leave what is kept.
   */
  core(): { kept: Uint8Array; share: number; middle: [number, number, number] } {
    const { n, x, v } = this;
    const kept = new Uint8Array(n);
    let top = 0;
    for (let i = 0; i < n; i++) if (!this.eaten[i] && this.rho[i]! > this.rho[top]!) top = i;
    const at = [x[3 * top]!, x[3 * top + 1]!, x[3 * top + 2]!];
    const near = Array.from({ length: n }, (_, i) => i).filter((i) => !this.eaten[i]);
    const dist = near.map((i) => Math.hypot(x[3 * i]! - at[0]!, x[3 * i + 1]! - at[1]!, x[3 * i + 2]! - at[2]!));
    const order = near.map((_, q) => q).sort((p, q) => dist[p]! - dist[q]!);
    const go = [0, 1, 2].map((c) => order.slice(0, 20).reduce((a, q) => a + v[3 * near[q]! + c]! / 20, 0));
    let within = 0;
    for (const q of order) {
      const i = near[q]!;
      const s = Math.hypot(v[3 * i]! - go[0]!, v[3 * i + 1]! - go[1]!, v[3 * i + 2]! - go[2]!);
      // Slower than what escapes from the mass nearer the middle, and nearer than the hole would let it be.
      const d = Math.max(dist[q]!, 0.05);
      if (within < 10 || (0.5 * s * s < within / n / d && d < 3)) {
        kept[i] = 1;
        within++;
      }
    }
    // Twenty blobs that happen to be near each other are no star.
    const share = this.rho[top]! > 0.02 ? within / n : 0;
    return { kept, share, middle: at as [number, number, number] };
  }
}
/** The spline all such programs use (Monaghan and Lattanzio, 1985). */
function kernel(d: number, h: number): number {
  const q = d / h;
  if (q >= 2) return 0;
  const k = 1 / (Math.PI * h * h * h);
  return q < 1 ? k * (1 - 1.5 * q * q + 0.75 * q * q * q) : k * 0.25 * (2 - q) * (2 - q) * (2 - q);
}
function slope(d: number, h: number): number {
  const q = d / h;
  if (q >= 2) return 0;
  const k = 1 / (Math.PI * h * h * h * h);
  return q < 1 ? k * (-3 * q + 2.25 * q * q) : -0.75 * k * (2 - q) * (2 - q);
}
/** For a share of the star's mass, the radius it lies within (the Lane-Emden equation for index 3/2, solved outwards). */
function polytrope(): (share: number) => number {
  const r: number[] = [];
  const m: number[] = [];
  let [xi, theta, d, mass] = [1e-4, 1, 0, 0];
  const h = 0.002;
  while (theta > 0) {
    r.push(xi);
    m.push(mass);
    const p = Math.max(theta, 0) ** 1.5;
    mass += xi * xi * p * h;
    d += (-p - (2 / xi) * d) * h;
    theta += d * h;
    xi += h;
  }
  return (share) => {
    let [lo, hi] = [0, m.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (m[mid]! < share * mass) lo = mid;
      else hi = mid;
    }
    return r[hi]! / xi;
  };
}
