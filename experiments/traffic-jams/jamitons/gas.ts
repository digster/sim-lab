// Traffic as a fluid (Aw and Rascle, 2000; Zhang, 2002): no cars, only how
// many there are to a kilometre, ρ, and how fast they go, u.
//
//   ρ_t + (ρ u)_x = 0                              cars are neither made nor lost
//   (u + h(ρ))_t + u (u + h(ρ))_x = [U(ρ) − u] / τ     drivers settle to the speed that suits
//
// h(ρ) is the "pressure": how hard a denser road ahead pushes back. If it
// rises less steeply than the wanted speed U falls, h′ < −U′, news travels
// slower than drivers would like and even traffic is unstable. It breaks up
// into waves that keep their shape for ever, very like detonations: jamitons
// (Flynn, Kasimov, Nave, Rosales and Seibold, 2009).
//
// Solved by finite volumes: each cell's cars and "eagerness" y = ρ (u + h)
// change by what crosses its two edges (the HLL flux of Harten, Lax and van
// Leer), with slopes inside cells (minmod) and two steps averaged (Heun).

export interface Road {
  /** Speed on an empty road (m/s), cars a metre when nose to tail. */
  free: number;
  full: number;
  /** Seconds to settle; size of the pressure (m/s) and its power. */
  tau: number;
  stiff: number;
  power: number;
}
export const ROAD: Road = { free: 25, full: 1 / 7.5, tau: 6, stiff: 6, power: 0.5 };

/** The speed that suits a crowding: it falls off early, so the most cars pass when the road is two fifths full. */
export const wanted = (q: Road, rho: number): number => (q.free * Math.max(0, 1 - rho / q.full)) / (1 + (1.5 * rho) / q.full);
const falls = (q: Road, rho: number): number => ((q.free / q.full) * 2.5) / (1 + (1.5 * rho) / q.full) ** 2;
export const pressure = (q: Road, rho: number): number => {
  const s = Math.min(Math.max(rho / q.full, 0), 0.995);
  return q.stiff * (s / (1 - s)) ** q.power;
};
const rise = (q: Road, rho: number): number => {
  const s = Math.min(Math.max(rho / q.full, 1e-4), 0.995);
  return ((q.stiff * q.power * (s / (1 - s)) ** (q.power - 1)) / (1 - s) ** 2) / q.full;
};
/** Positive where even traffic stays even. */
export const steady = (q: Road, rho: number): number => rise(q, rho) - falls(q, rho);

export class Gas {
  readonly n: number;
  readonly length: number;
  readonly dx: number;
  readonly road: Road;
  rho: Float64Array;
  y: Float64Array;
  time = 0;
  constructor(road: Road, length: number, average: number, n = 400) {
    this.road = road;
    this.length = length;
    this.n = n;
    this.dx = length / n;
    this.rho = new Float64Array(n);
    this.y = new Float64Array(n);
    // Even but for one part in two hundred.
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n;
      const r = average * (1 + 0.005 * Math.sin(2 * Math.PI * x) + 0.003 * Math.sin(6 * Math.PI * x + 1));
      this.rho[i] = r;
      this.y[i] = r * (wanted(road, r) + pressure(road, r));
    }
  }
  speed(i: number): number {
    const r = this.rho[i]!;
    return Math.max(0, this.y[i]! / r - pressure(this.road, r));
  }
  /** Rates of change of both, from what crosses the edges. */
  private rates(rho: Float64Array, y: Float64Array, outR: Float64Array, outY: Float64Array): number {
    const { n, road, dx } = this;
    const minmod = (a: number, b: number): number => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b);
    const slopeR = new Float64Array(n);
    const slopeW = new Float64Array(n);
    // Slopes are taken in density and in w = u + h, which cars carry with them.
    for (let i = 0; i < n; i++) {
      const l = (i + n - 1) % n;
      const r = (i + 1) % n;
      slopeR[i] = minmod(rho[i]! - rho[l]!, rho[r]! - rho[i]!) / 2;
      slopeW[i] = minmod(y[i]! / rho[i]! - y[l]! / rho[l]!, y[r]! / rho[r]! - y[i]! / rho[i]!) / 2;
    }
    outR.fill(0);
    outY.fill(0);
    let fastest = 1e-6;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const rl = rho[i]! + slopeR[i]!;
      const wl = y[i]! / rho[i]! + slopeW[i]!;
      const rr = rho[j]! - slopeR[j]!;
      const wr = y[j]! / rho[j]! - slopeW[j]!;
      const ul = Math.max(0, wl - pressure(road, rl));
      const ur = Math.max(0, wr - pressure(road, rr));
      // News goes at u − ρ h′ (backwards through the traffic) and at u (with it).
      const sl = Math.min(ul - rl * rise(road, rl), ur - rr * rise(road, rr), 0);
      const sr = Math.max(ul, ur, 0);
      fastest = Math.max(fastest, -sl, sr);
      const w = 1 / Math.max(sr - sl, 1e-9);
      const fr = (sr * rl * ul - sl * rr * ur + sl * sr * (rr - rl)) * w;
      const fy = (sr * rl * wl * ul - sl * rr * wr * ur + sl * sr * (rr * wr - rl * wl)) * w;
      outR[i]! -= fr / dx;
      outR[j]! += fr / dx;
      outY[i]! -= fy / dx;
      outY[j]! += fy / dx;
    }
    for (let i = 0; i < n; i++) {
      const u = Math.max(0, y[i]! / rho[i]! - pressure(road, rho[i]!));
      outY[i]! += (rho[i]! * (wanted(road, rho[i]!) - u)) / road.tau;
    }
    return fastest;
  }
  private a = [0, 0, 0, 0].map(() => new Float64Array(0));
  /** Goes on for `dt` seconds in as many steps as are safe. */
  run(dt: number): void {
    const { n } = this;
    if (this.a[0]!.length !== n) this.a = [0, 0, 0, 0].map(() => new Float64Array(n));
    const [r1, y1, r2, y2] = this.a as [Float64Array, Float64Array, Float64Array, Float64Array];
    let left = dt;
    while (left > 1e-9) {
      const fastest = this.rates(this.rho, this.y, r1, y1);
      const h = Math.min(left, (0.42 * this.dx) / fastest);
      const rho = this.rho.map((v, i) => Math.max(1e-5, v + h * r1[i]!));
      const y = this.y.map((v, i) => Math.max(0, v + h * y1[i]!));
      this.rates(rho, y, r2, y2);
      for (let i = 0; i < n; i++) {
        this.rho[i] = Math.min(Math.max(1e-5, this.rho[i]! + (h / 2) * (r1[i]! + r2[i]!)), 0.995 * this.road.full);
        this.y[i] = Math.max(0, this.y[i]! + (h / 2) * (y1[i]! + y2[i]!));
      }
      left -= h;
      this.time += h;
    }
  }
  /** Brakes the traffic round a place: speed is taken, cars stay. */
  brake(share: number, wide: number, strength: number): void {
    for (let i = 0; i < this.n; i++) {
      let d = Math.abs((i + 0.5) / this.n - share);
      d = Math.min(d, 1 - d) * this.length;
      const keep = 1 - strength * Math.exp(-((d / wide) ** 2));
      const u = this.speed(i) * keep;
      this.y[i] = this.rho[i]! * (u + pressure(this.road, this.rho[i]!));
    }
  }
  cars(): number {
    return this.rho.reduce((a, b) => a + b, 0) * this.dx;
  }
  /** Cars past a place in an hour, averaged round the road. */
  flow(): number {
    let q = 0;
    for (let i = 0; i < this.n; i++) q += this.rho[i]! * this.speed(i);
    return (q / this.n) * 3600;
  }
}
