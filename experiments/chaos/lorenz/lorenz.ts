// The Lorenz system (Lorenz, 1963): three equations Edward Lorenz cut down
// from a model of convection, a layer of fluid heated from below.
//
//   x' = σ (y − x),   y' = x (ρ − z) − y,   z' = x y − β z
//
// x is how fast the fluid rolls, y and z how the temperature differs across
// and along the layer. With Lorenz's values (σ = 10, ρ = 28, β = 8/3) every
// trajectory falls onto the butterfly-shaped attractor and wanders between
// its two wings in an order that never repeats, and two trajectories that
// start almost together separate exponentially.

export interface Coefficients {
  sigma: number;
  rho: number;
  beta: number;
}

/** A cloud of points, each a state (x, y, z), stepped with RK4. */
export class Cloud {
  readonly n: number;
  readonly state: Float64Array;
  private k: Float64Array[];
  private tmp: Float64Array;

  /** n points spread uniformly through a ball of `radius` around `centre`. */
  constructor(n: number, centre: [number, number, number], radius: number, seed = 1) {
    this.n = n;
    this.state = new Float64Array(n * 3);
    let a = seed >>> 0;
    const rand = (): number => {
      // mulberry32
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0;
      do {
        x = rand() * 2 - 1;
        y = rand() * 2 - 1;
        z = rand() * 2 - 1;
      } while (x * x + y * y + z * z > 1);
      this.state[i * 3] = centre[0] + radius * x;
      this.state[i * 3 + 1] = centre[1] + radius * y;
      this.state[i * 3 + 2] = centre[2] + radius * z;
    }
    this.k = [0, 1, 2, 3].map(() => new Float64Array(n * 3));
    this.tmp = new Float64Array(n * 3);
  }

  static derivative(s: Float64Array, out: Float64Array, n: number, c: Coefficients): void {
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const x = s[o]!, y = s[o + 1]!, z = s[o + 2]!;
      out[o] = c.sigma * (y - x);
      out[o + 1] = x * (c.rho - z) - y;
      out[o + 2] = x * y - c.beta * z;
    }
  }

  step(h: number, c: Coefficients): void {
    const { state: s, tmp, n } = this;
    const [k1, k2, k3, k4] = this.k as [Float64Array, Float64Array, Float64Array, Float64Array];
    const len = n * 3;
    Cloud.derivative(s, k1, n, c);
    for (let i = 0; i < len; i++) tmp[i] = s[i]! + 0.5 * h * k1[i]!;
    Cloud.derivative(tmp, k2, n, c);
    for (let i = 0; i < len; i++) tmp[i] = s[i]! + 0.5 * h * k2[i]!;
    Cloud.derivative(tmp, k3, n, c);
    for (let i = 0; i < len; i++) tmp[i] = s[i]! + h * k3[i]!;
    Cloud.derivative(tmp, k4, n, c);
    for (let i = 0; i < len; i++) s[i] = s[i]! + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
  }
}

/**
 * The largest Lyapunov exponent, by following two trajectories a tiny
 * distance apart and, every `every` time units, adding up the log of how
 * much their separation grew and pulling the second back to the original
 * distance along the same direction (Benettin et al., 1980). Lorenz's
 * values give about 0.906 per time unit.
 */
export function lyapunov(c: Coefficients, duration: number, h = 0.002, every = 0.1): number {
  const pair = new Cloud(2, [1, 1, 20], 0);
  const s = pair.state;
  const d0 = 1e-8;
  // Settle onto the attractor first.
  for (let t = 0; t < 20; t += h) pair.step(h, c);
  s[3] = s[0]! + d0;
  s[4] = s[1]!;
  s[5] = s[2]!;
  let sum = 0;
  const per = Math.round(every / h);
  const rounds = Math.round(duration / every);
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < per; k++) pair.step(h, c);
    const dx: number = s[3]! - s[0]!;
    const dy: number = s[4]! - s[1]!;
    const dz: number = s[5]! - s[2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    sum += Math.log(d / d0);
    s[3] = s[0]! + (dx * d0) / d;
    s[4] = s[1]! + (dy * d0) / d;
    s[5] = s[2]! + (dz * d0) / d;
  }
  return sum / (rounds * per * h);
}
