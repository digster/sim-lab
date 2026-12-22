// The whole movement as one unknown: a string of poses from here to there,
// pulled straight by one cost and pushed out of obstacles by another
// (CHOMP: Ratliff, Zucker, Bagnell and Srinivasa, 2009).
//
// Followed downhill pose by pose, a push on one pose would make a kink there.
// So the slope is first smoothed through the string itself, by solving
// A Δ = slope with A the string's stiffness: a push anywhere bends the whole
// movement gently. The last pose is walked to the target separately, by damped
// least squares, and the string goes with it.

import { type Arm, type Ball, nearest, room, THICK, unwind } from "../shared/arm.ts";
import { clamp } from "../shared/kit.ts";

export const POSES = 28;
export interface Weights {
  margin: number;
  avoid: number;
  smooth: number;
}

/** Cost of being so far from a ball, and its slope: nothing beyond the margin, rising inside it (hinge). */
export function fear(d: number, margin: number): [number, number] {
  if (d >= margin) return [0, 0];
  if (d < 0) return [margin / 2 - d, -1];
  return [(margin - d) ** 2 / (2 * margin), -(margin - d) / margin];
}

export class Movement {
  readonly n: number;
  /** Poses, one after another; the first is where the arm is and stays. */
  q: Float64Array[];
  cost = Infinity;
  /** Least room to any ball along it (m), and how far the hand ends from the target (m). */
  room = 0;
  miss = 0;
  history: number[] = [];

  /** Rounds since it was thought up. */
  age = 0;

  /** Straight from one pose to another, or by way of a third. */
  constructor(from: Float64Array, to: Float64Array, by: Float64Array | null = null) {
    this.n = from.length;
    const half = (POSES - 1) / 2;
    this.q = Array.from({ length: POSES }, (_, k) =>
      by === null ? from.map((v, i) => v + ((to[i]! - v) * k) / (POSES - 1)) : k < half ? from.map((v, i) => v + ((by[i]! - v) * k) / half) : by.map((v, i) => v + ((to[i]! - v) * (k - half)) / half),
    );
  }
  get clear(): boolean {
    return this.room > 0 && this.miss < 0.01;
  }
  length(): number {
    let sum = 0;
    for (let k = 1; k < POSES; k++) for (let i = 0; i < this.n; i++) sum += Math.abs(this.q[k]![i]! - this.q[k - 1]![i]!);
    return sum;
  }
  /** Cost and its slope for a string of poses: how close it goes to balls, averaged over time, and how long it is. */
  private judge(q: Float64Array[], arm: Arm, balls: Ball[], w: Weights, slope: Float64Array[]): number {
    const { n } = this;
    let cost = 0;
    this.room = Infinity;
    for (const g of slope) g.fill(0);
    // Looked at twice as often as there are poses, or it would learn to leap over a ball between two of them.
    const share = w.avoid / (2 * POSES);
    const at = new Float64Array(n);
    const g = new Float64Array(n);
    for (let h = 1; h < 2 * POSES - 1; h++) {
      const k = h >> 1;
      const half = h & 1;
      for (let i = 0; i < n; i++) at[i] = half ? (q[k]![i]! + q[k + 1]![i]!) / 2 : q[k]![i]!;
      arm.angle.set(at);
      arm.place();
      g.fill(0);
      for (let i = 0; i < n; i++) {
        for (const b of balls) {
          const [d, t, ox, oy] = nearest(arm.x[i]!, arm.y[i]!, arm.x[i + 1]!, arm.y[i + 1]!, b.x, b.y);
          const free = d - b.r - THICK;
          this.room = Math.min(this.room, free);
          const [c, s] = fear(free, w.margin);
          if (c === 0) continue;
          cost += share * c;
          // A push on a place of the arm turns every joint before it by its lever arm.
          const px = arm.x[i]! + (arm.x[i + 1]! - arm.x[i]!) * t;
          const py = arm.y[i]! + (arm.y[i + 1]! - arm.y[i]!) * t;
          for (let j = 0; j <= i; j++) g[j]! += share * s * (-(py - arm.y[j]!) * ox + (px - arm.x[j]!) * oy);
        }
        // Joint stops, as a stiff wall.
        const over = i > 0 ? Math.abs(at[i]!) - arm.bend : 0;
        if (over > 0) {
          cost += share * 4 * over * over;
          g[i]! += share * 8 * over * Math.sign(at[i]!);
        }
      }
      for (let i = 0; i < n; i++) {
        slope[k]![i]! += half ? g[i]! / 2 : g[i]!;
        if (half) slope[k + 1]![i]! += g[i]! / 2;
      }
    }
    // The string would like each pose half-way between its neighbours.
    for (let k = 1; k < POSES; k++) {
      for (let i = 0; i < n; i++) {
        const back = q[k]![i]! - q[k - 1]![i]!;
        cost += (w.smooth * POSES * back * back) / 2;
        slope[k]![i]! += w.smooth * POSES * back;
        if (k > 1) slope[k - 1]![i]! -= w.smooth * POSES * back;
      }
    }
    return cost;
  }
  /** Walks the last pose to the target (damped least squares), and lets the string follow in proportion. */
  private follow(arm: Arm, tx: number, ty: number): void {
    const { n } = this;
    const end = this.q[POSES - 1]!;
    arm.angle.set(end);
    arm.place();
    const hx = arm.x[n]!;
    const hy = arm.y[n]!;
    this.miss = Math.hypot(tx - hx, ty - hy);
    if (this.miss < 1e-4) return;
    let [xx, xy, yy] = [0.01, 0, 0.01];
    for (let i = 0; i < n; i++) {
      const jx = -(hy - arm.y[i]!);
      const jy = hx - arm.x[i]!;
      xx += jx * jx;
      xy += jx * jy;
      yy += jy * jy;
    }
    const det = xx * yy - xy * xy;
    const fx = (yy * (tx - hx) - xy * (ty - hy)) / det;
    const fy = (xx * (ty - hy) - xy * (tx - hx)) / det;
    for (let i = 0; i < n; i++) {
      const d = clamp(-(hy - arm.y[i]!) * fx + (hx - arm.x[i]!) * fy, -0.2, 0.2);
      for (let k = 1; k < POSES; k++) this.q[k]![i]! += (d * k) / (POSES - 1);
    }
    this.cost = Infinity; // it is another problem now
  }
  /** How bold steps are: longer while they help, much shorter when one does not. */
  private bold = 0.15;
  /** One round: a step downhill, taken back if it made things worse. */
  improve(arm: Arm, balls: Ball[], tx: number, ty: number, w: Weights): void {
    const { n } = this;
    this.age++;
    this.follow(arm, tx, ty);
    const slope = this.q.map(() => new Float64Array(n));
    const now = this.judge(this.q, arm, balls, w, slope);
    const roomNow = this.room;
    const trial = this.q.map((q) => q.slice());
    for (let i = 0; i < n; i++) {
      // A⁻¹ slope, A having 2 on its diagonal and −1 beside it; both ends stay where they are.
      const c = new Float64Array(POSES);
      const d = new Float64Array(POSES);
      for (let k = 1; k < POSES - 1; k++) {
        const m = 2 + c[k - 1]!;
        c[k] = -1 / m;
        d[k] = (slope[k]![i]! + d[k - 1]!) / m;
      }
      for (let k = POSES - 3; k >= 1; k--) d[k]! -= c[k]! * d[k + 1]!;
      for (let k = 1; k < POSES - 1; k++) trial[k]![i]! -= clamp((this.bold / (w.smooth * POSES)) * d[k]!, -0.15, 0.15);
    }
    const then = this.judge(trial, arm, balls, w, slope);
    if (then < now) {
      this.q = trial;
      this.cost = then;
      this.bold = Math.min(1, this.bold * 1.25);
    } else {
      this.cost = now;
      this.room = roomNow;
      this.bold *= 0.35;
      if (this.bold < 1e-4) this.bold = 0.02;
    }
    this.history.push(this.cost);
    if (this.history.length > 500) this.history.shift();
  }
  /** The pose at a share of the way, starting and stopping gently. */
  at(share: number): Float64Array {
    const s = clamp(share, 0, 1);
    const eased = s * s * s * (10 - 15 * s + 6 * s * s) * (POSES - 1);
    const k = Math.min(Math.floor(eased), POSES - 2);
    return this.q[k]!.map((v, i) => v + (this.q[k + 1]![i]! - v) * (eased - k));
  }
}

/**
 * Several ideas for one movement, improved side by side. Downhill only leads
 * to the nearest hollow, and one with a ball in the way is a hollow like any
 * other; so an idea that has got stuck is dropped for a fresh one, by way of
 * a pose picked at random.
 */
export class Ideas {
  list: Movement[] = [];
  best = 0;
  rounds = 0;
  /** Ideas thrown away. */
  dropped = 0;
  private from: Float64Array;
  private goals: Float64Array[];
  private arm: Arm;
  private rand: () => number;
  constructor(arm: Arm, goals: Float64Array[], count: number, rand: () => number) {
    this.arm = arm.copy();
    this.from = arm.angle.slice();
    this.goals = goals;
    this.rand = rand;
    for (let i = 0; i < count; i++) this.list.push(i < goals.length ? new Movement(this.from, unwind(this.from, goals[i]!)) : this.fresh([]));
  }
  private fresh(balls: Ball[]): Movement {
    const { arm, rand } = this;
    const goal = this.goals[Math.floor(rand() * this.goals.length)]!;
    const by = new Float64Array(arm.n);
    for (let k = 0; k < 40; k++) {
      for (let i = 0; i < arm.n; i++) by[i] = i === 0 ? this.from[0]! + (rand() * 2 - 1) * Math.PI : (rand() * 2 - 1) * Math.min(arm.bend, 2.2);
      arm.angle.set(by);
      arm.place();
      if (room(arm, balls) > 0.02) break;
    }
    return new Movement(this.from, unwind(by, goal), by);
  }
  improve(balls: Ball[], tx: number, ty: number, w: Weights): void {
    this.rounds++;
    for (const m of this.list) m.improve(this.arm, balls, tx, ty, w);
    const worth = (m: Movement): number => m.cost + (m.clear ? 0 : 1e6);
    this.best = this.list.reduce((b, m, i) => (worth(m) < worth(this.list[b]!) ? i : b), 0);
    this.list.forEach((m, i) => {
      const was = m.history[m.history.length - 25];
      const stuck = m.age > 60 && !m.clear && was !== undefined && was < m.cost * 1.03;
      // Something else that works: a clear idea that is much the dearer makes room too.
      const beaten = m.age > 150 && i !== this.best && this.list[this.best]!.clear && m.cost > 1.02 * this.list[this.best]!.cost;
      if (stuck || beaten) {
        this.list[i] = this.fresh(balls);
        this.dropped++;
      }
    });
  }
}
