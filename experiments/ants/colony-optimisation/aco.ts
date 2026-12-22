// Ant colony optimisation (Dorigo, 1992): let made-up ants look for a short
// round trip through many towns. Each goes from town to town, preferring near
// ones and ways that smell of earlier ants; the best trip found is marked
// afresh, and all marks fade. In the form of the MAX-MIN ant system (Stützle
// and Hoos, 2000): only the best ant marks, and no way may smell of nothing or
// of too much, or they would all soon walk alike.

import { random } from "../shared/kit.ts";

export interface Method {
  ants: number;
  /** Weight of scent, and of nearness; share of the marks lost a round. */
  scent: number;
  nearness: number;
  fades: number;
  /** Whether each ant untangles its trip before it is judged. */
  untangle: boolean;
}
export class Towns {
  x: number[];
  y: number[];
  far: Float64Array;
  constructor(x: number[], y: number[]) {
    this.x = x;
    this.y = y;
    const n = x.length;
    this.far = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) this.far[i * n + j] = Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!);
  }
  get n(): number {
    return this.x.length;
  }
  length(trip: ArrayLike<number>): number {
    let s = 0;
    for (let k = 0; k < trip.length; k++) s += this.far[trip[k]! * this.n + trip[(k + 1) % trip.length]!]!;
    return s;
  }
}
/** Always on to the nearest town not yet seen. */
export function nearest(t: Towns, from = 0): number[] {
  const seen = new Uint8Array(t.n);
  const trip = [from];
  seen[from] = 1;
  while (trip.length < t.n) {
    const at = trip[trip.length - 1]!;
    let best = -1;
    for (let j = 0; j < t.n; j++) if (!seen[j] && (best < 0 || t.far[at * t.n + j]! < t.far[at * t.n + best]!)) best = j;
    seen[best] = 1;
    trip.push(best);
  }
  return trip;
}
/** Two-opt (Croes, 1958): wherever two legs cross, turn the stretch between them round, until none do. */
export function untangle(t: Towns, trip: number[]): number[] {
  const n = trip.length;
  const { far } = t;
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < n - 1; i++) {
      const a = trip[i]! * t.n;
      const b = trip[i + 1]!;
      for (let j = i + 2; j < n; j++) {
        const c = trip[j]!;
        const d = trip[(j + 1) % n]!;
        if (d === trip[i]) continue;
        if (far[a + c]! + far[b * t.n + d]! < far[a + b]! + far[c * t.n + d]! - 1e-9) {
          for (let l = i + 1, r = j; l < r; l++, r--) [trip[l], trip[r]] = [trip[r]!, trip[l]!];
          again = true;
          break;
        }
      }
    }
  }
  return trip;
}
export class Ants {
  readonly towns: Towns;
  scent: Float64Array;
  best: number[];
  length: number;
  /** The best of the last round, and its length. */
  latest: number[] = [];
  latestLength = 0;
  round = 0;
  /** Rounds since the best got better. */
  stale = 0;
  method: Method;
  private rand: () => number;
  private draw: Float64Array;
  constructor(towns: Towns, method: Method, seed = 1) {
    this.towns = towns;
    this.method = method;
    this.rand = random(seed);
    this.best = nearest(towns);
    this.length = towns.length(this.best);
    this.scent = new Float64Array(towns.n ** 2).fill(this.top());
    this.draw = new Float64Array(towns.n);
  }
  /** The most and the least a way may smell. */
  top(): number {
    return 1 / (this.method.fades * this.length);
  }
  low(): number {
    // So that an ant that always had the best way before it would still take it only about one time in twenty all the way round.
    const n = this.towns.n;
    const p = 0.05 ** (1 / n);
    return Math.min(this.top(), (this.top() * (1 - p)) / ((n / 2 - 1) * p));
  }
  private walk(want: Float64Array): number[] {
    const { n } = this.towns;
    const { draw, rand } = this;
    const seen = new Uint8Array(n);
    let at = Math.floor(rand() * n);
    const trip = [at];
    seen[at] = 1;
    for (let k = 1; k < n; k++) {
      let sum = 0;
      for (let j = 0; j < n; j++) sum += draw[j] = seen[j] ? 0 : want[at * n + j]!;
      let pick = rand() * sum;
      let to = -1;
      for (let j = 0; j < n; j++) {
        if (seen[j]) continue;
        to = j;
        pick -= draw[j]!;
        if (pick <= 0) break;
      }
      at = to;
      seen[at] = 1;
      trip.push(at);
    }
    return trip;
  }
  /** One round: every ant walks, the best of them (or the best ever) is marked, everything fades. */
  go(): void {
    const { towns: t, method: m, scent } = this;
    const n = t.n;
    if (n < 4) return;
    const want = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) want[i] = scent[i]! ** m.scent * (1 / Math.max(t.far[i]!, 1e-9)) ** m.nearness;
    let best: number[] = [];
    let least = Infinity;
    for (let a = 0; a < m.ants; a++) {
      const trip = this.walk(want);
      if (m.untangle) untangle(t, trip);
      const l = t.length(trip);
      if (l < least) [best, least] = [trip, l];
    }
    this.latest = best;
    this.latestLength = least;
    this.round++;
    this.stale++;
    if (least < this.length - 1e-9) {
      this.best = best.slice();
      this.length = least;
      this.stale = 0;
    }
    const mark = this.round % 5 === 0 ? this.best : best;
    const add = 1 / t.length(mark);
    const [lo, hi] = [this.low(), this.top()];
    for (let i = 0; i < n * n; i++) scent[i]! *= 1 - m.fades;
    for (let k = 0; k < n; k++) {
      const a = mark[k]!;
      const b = mark[(k + 1) % n]!;
      scent[a * n + b]! += add;
      scent[b * n + a]! += add;
    }
    for (let i = 0; i < n * n; i++) scent[i] = Math.min(hi, Math.max(lo, scent[i]!));
    if (this.stale > 250) {
      // Everyone walks alike and nothing new comes: air the place and begin again, keeping the best.
      scent.fill(hi);
      this.stale = 0;
    }
  }
}
