// Planning by growing trees (RRT-Connect: Kuffner and LaValle, 2000). An arm
// with n joints is a point in a space of n angles. A ball in the room becomes
// a strange blob there: all the poses that touch it. Going round obstacles
// is then taking a point through a maze.
//
// The maze is never drawn up; it is felt out. One tree grows from the pose
// the arm is in, another from those that reach the target. Pick a pose at
// random; the first tree grows a step towards it from its nearest pose; the
// other then runs as far as it can towards the new one. Swap, and repeat
// until they meet.

import { type Arm, type Ball, room } from "../shared/arm.ts";
import { clamp } from "../shared/kit.ts";

export interface Tree {
  q: Float64Array[];
  parent: number[];
}
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Planner {
  readonly n: number;
  /** From the start, and from the goals. */
  trees: [Tree, Tree];
  path: Float64Array[] | null = null;
  checks = 0;
  /** How far a tree grows at once, and how finely the way is felt (radians). */
  stride = 0.22;
  feel = 0.05;
  private arm: Arm;
  private balls: Ball[];
  private rand: () => number;
  private turn = 0;
  clear: number;

  constructor(arm: Arm, balls: Ball[], start: Float64Array, goals: Float64Array[], rand: () => number, clear = 0.012) {
    this.n = start.length;
    this.arm = arm.copy();
    this.balls = balls;
    this.rand = rand;
    this.clear = clear;
    this.trees = [
      { q: [start.slice()], parent: [-1] },
      { q: goals.map((g) => g.slice()), parent: goals.map(() => -1) },
    ];
  }
  free(q: ArrayLike<number>): boolean {
    this.checks++;
    this.arm.angle.set(q);
    this.arm.place();
    return room(this.arm, this.balls) > this.clear;
  }
  /** From one pose to another: joint 1 goes the short way round, the rest straight. */
  private gapOf(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
    return Float64Array.from({ length: this.n }, (_, i) => (i === 0 ? wrap(b[0]! - a[0]!) : b[i]! - a[i]!));
  }
  apart(a: ArrayLike<number>, b: ArrayLike<number>): number {
    let s = wrap(b[0]! - a[0]!) ** 2;
    for (let i = 1; i < this.n; i++) s += (b[i]! - a[i]!) ** 2;
    return Math.sqrt(s);
  }
  /** Whether the arm can go straight from one pose to another. */
  open(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
    const d = this.gapOf(a, b);
    const steps = Math.max(1, Math.ceil(this.apart(a, b) / this.feel));
    for (let s = 1; s <= steps; s++) if (!this.free(d.map((v, i) => a[i]! + (v * s) / steps))) return false;
    return true;
  }
  private near(t: Tree, q: ArrayLike<number>): number {
    let [best, far] = [0, Infinity];
    t.q.forEach((p, i) => {
      const d = this.apart(p, q);
      if (d < far) [best, far] = [i, d];
    });
    return best;
  }
  /** Grows a tree one stride towards a pose. Returns the new node, or −1 if something is in the way; and whether it got there. */
  private grow(t: Tree, q: ArrayLike<number>): [number, boolean] {
    const i = this.near(t, q);
    const from = t.q[i]!;
    const far = this.apart(from, q);
    if (far < 1e-6) return [i, true];
    const share = Math.min(1, this.stride / far);
    const to = this.gapOf(from, q).map((v, k) => from[k]! + v * share);
    if (!this.open(from, to)) return [-1, false];
    t.q.push(to);
    t.parent.push(i);
    return [t.q.length - 1, share === 1];
  }
  /** One random pose's worth of growing. True once the trees have met. */
  step(): boolean {
    if (this.path) return true;
    const [a, b] = this.turn === 0 ? this.trees : ([this.trees[1], this.trees[0]] as [Tree, Tree]);
    const bend = this.arm.bend;
    const pick = Float64Array.from({ length: this.n }, (_, i) => (this.rand() * 2 - 1) * (i === 0 ? Math.PI : bend));
    const [i] = this.grow(a, pick);
    if (i >= 0) {
      for (;;) {
        const [j, there] = this.grow(b, a.q[i]!);
        if (j < 0) break;
        if (there) {
          const up = (t: Tree, k: number): Float64Array[] => {
            const out: Float64Array[] = [];
            for (let p = k; p >= 0; p = t.parent[p]!) out.push(t.q[p]!);
            return out;
          };
          const [s, g] = this.turn === 0 ? [up(a, i), up(b, j)] : [up(b, j), up(a, i)];
          this.path = this.unroll([...s.reverse(), ...g.slice(1)]);
          return true;
        }
      }
    }
    this.turn = 1 - this.turn;
    return false;
  }
  /** Lets joint 1 run on past half a turn instead of jumping back. */
  private unroll(path: Float64Array[]): Float64Array[] {
    const out = [path[0]!.slice()];
    for (let k = 1; k < path.length; k++) {
      const d = this.gapOf(path[k - 1]!, path[k]!);
      out.push(d.map((v, i) => out[k - 1]![i]! + v));
    }
    return out;
  }
  length(path: Float64Array[] | null = this.path): number {
    if (!path) return 0;
    let s = 0;
    for (let k = 1; k < path.length; k++) s += Math.hypot(...path[k]!.map((v, i) => v - path[k - 1]![i]!));
    return s;
  }
  /** Tries to cut a corner: two places on the path, joined straight if nothing is in the way. */
  shorten(): void {
    const p = this.path;
    if (!p || p.length < 3) return;
    const place = (): [number, Float64Array] => {
      const k = Math.floor(this.rand() * (p.length - 1));
      const t = this.rand();
      return [k, p[k]!.map((v, i) => v + (p[k + 1]![i]! - v) * t)];
    };
    let [a, b] = [place(), place()];
    if (a[0] > b[0]) [a, b] = [b, a];
    if (a[0] === b[0]) return;
    const straight = Math.hypot(...a[1].map((v, i) => v - b[1][i]!));
    const along = this.length([a[1], ...p.slice(a[0] + 1, b[0] + 1), b[1]]);
    if (straight > along - 1e-6) return;
    // Straight in the unrolled angles, felt out like any other.
    const steps = Math.max(1, Math.ceil(straight / this.feel));
    for (let s = 1; s < steps; s++) if (!this.free(a[1].map((v, i) => v + ((b[1][i]! - v) * s) / steps))) return;
    this.path = [...p.slice(0, a[0] + 1), a[1], b[1], ...p.slice(b[0] + 1)];
  }
  /** The pose at so many radians along the path. */
  at(far: number): Float64Array {
    const p = this.path!;
    let left = far;
    for (let k = 1; k < p.length; k++) {
      const d = Math.hypot(...p[k]!.map((v, i) => v - p[k - 1]![i]!));
      if (left <= d) return p[k - 1]!.map((v, i) => v + (p[k]![i]! - v) * clamp(left / Math.max(d, 1e-9), 0, 1));
      left -= d;
    }
    return p[p.length - 1]!.slice();
  }
}
