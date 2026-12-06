// A swarm of double pendulums: two equal rods of length 1 m with equal
// point masses at their ends, swinging under gravity without friction. The
// state of each is four numbers: the two angles from straight down (θ₁ for
// the upper rod, θ₂ for the lower) and their rates (ω₁, ω₂).
//
// The equations of motion come from the Lagrangian; for equal masses m and
// lengths l (Δ = θ₁ − θ₂, D = 3 − cos 2Δ):
//
//   ω₁' = (−3 g sin θ₁ − g sin(θ₁ − 2θ₂) − 2 sin Δ (ω₂² + ω₁² cos Δ)) / D
//   ω₂' = 2 sin Δ (2 ω₁² + 2 g cos θ₁ + ω₂² cos Δ) / D
//
// (lengths of 1 m make them plain). They are stepped with classic RK4.

export const G = 9.81;

export class Swarm {
  readonly n: number;
  /** θ₁, θ₂, ω₁, ω₂ for each pendulum, interleaved. */
  readonly state: Float64Array;
  private k = [new Float64Array(0), new Float64Array(0), new Float64Array(0), new Float64Array(0)];
  private tmp: Float64Array;

  /** n pendulums at rest, upper angles spread evenly over `spread`
   * radians around theta1, all lower angles theta2. */
  constructor(n: number, theta1: number, theta2: number, spread: number) {
    this.n = n;
    this.state = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) {
      const offset = n > 1 ? (i / (n - 1) - 0.5) * spread : 0;
      this.state[i * 4] = theta1 + offset;
      this.state[i * 4 + 1] = theta2;
    }
    this.k = this.k.map(() => new Float64Array(n * 4));
    this.tmp = new Float64Array(n * 4);
  }

  /** The rates of change of every pendulum's state, into `out`. */
  static derivative(s: Float64Array, out: Float64Array, n: number): void {
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const t1 = s[o]!;
      const t2 = s[o + 1]!;
      const w1 = s[o + 2]!;
      const w2 = s[o + 3]!;
      const delta = t1 - t2;
      const sd = Math.sin(delta);
      const cd = Math.cos(delta);
      const d = 3 - Math.cos(2 * delta);
      out[o] = w1;
      out[o + 1] = w2;
      out[o + 2] = (-3 * G * Math.sin(t1) - G * Math.sin(t1 - 2 * t2) - 2 * sd * (w2 * w2 + w1 * w1 * cd)) / d;
      out[o + 3] = (2 * sd * (2 * w1 * w1 + 2 * G * Math.cos(t1) + w2 * w2 * cd)) / d;
    }
  }

  /** One RK4 step of h seconds for every pendulum. */
  step(h: number): void {
    const { state: s, tmp, n } = this;
    const [k1, k2, k3, k4] = this.k as [Float64Array, Float64Array, Float64Array, Float64Array];
    const len = n * 4;
    Swarm.derivative(s, k1, n);
    for (let i = 0; i < len; i++) tmp[i] = s[i]! + 0.5 * h * k1[i]!;
    Swarm.derivative(tmp, k2, n);
    for (let i = 0; i < len; i++) tmp[i] = s[i]! + 0.5 * h * k2[i]!;
    Swarm.derivative(tmp, k3, n);
    for (let i = 0; i < len; i++) tmp[i] = s[i]! + h * k3[i]!;
    Swarm.derivative(tmp, k4, n);
    for (let i = 0; i < len; i++) s[i] = s[i]! + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
  }

  /** Energy of pendulum i per unit mass (J/kg): kinetic plus potential,
   * with the pivot at height 0. */
  energy(i: number): number {
    const o = i * 4;
    const [t1, t2, w1, w2] = [this.state[o]!, this.state[o + 1]!, this.state[o + 2]!, this.state[o + 3]!];
    const kinetic = w1 * w1 + 0.5 * w2 * w2 + w1 * w2 * Math.cos(t1 - t2);
    const potential = -G * (2 * Math.cos(t1) + Math.cos(t2));
    return kinetic + potential;
  }

  /**
   * How far apart the swarm has drifted: the root-mean-square distance of
   * the pendulums' states from the first one's (angles wrapped, rates in
   * rad/s scaled by 1/√g s so both count alike). Grows like e^(λt) while
   * small: λ is the largest Lyapunov exponent.
   */
  spread(): number {
    const s = this.state;
    const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
    const k = 1 / Math.sqrt(G);
    let sum = 0;
    for (let i = 1; i < this.n; i++) {
      const o = i * 4;
      const d1 = wrap(s[o]! - s[0]!);
      const d2 = wrap(s[o + 1]! - s[1]!);
      const d3 = (s[o + 2]! - s[2]!) * k;
      const d4 = (s[o + 3]! - s[3]!) * k;
      sum += d1 * d1 + d2 * d2 + d3 * d3 + d4 * d4;
    }
    return Math.sqrt(sum / Math.max(this.n - 1, 1));
  }
}

/**
 * The angles that put the lower bob at (x, y) metres from the pivot (y up),
 * elbow bent one way; null if out of reach (beyond 2 m, or the pivot itself).
 */
export function reach(x: number, y: number): [number, number] | null {
  const r = Math.hypot(x, y);
  if (r > 2 || r < 1e-6) return null;
  // Angle of the target from straight down, and the bend at the elbow.
  const target = Math.atan2(x, -y);
  const half = Math.acos(r / 2);
  return [target + half, target - half];
}
