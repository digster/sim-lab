// The double bridge (Goss, Aron, Deneubourg and Pasteels, 1989). Between nest
// and food lies a bridge that parts in two and joins again. At each fork an
// ant chooses by what it smells there, likelier the more there is, and more
// than in proportion:
//
//   P(short) = (k + S)ⁿ / [(k + S)ⁿ + (k + L)ⁿ],   k = 20, n = 2 as measured,
//
// S and L being the ants that have marked each branch at that fork. Every ant
// marks its choice as it goes on and as it comes off. Nobody compares the two;
// but ants that took the short one are back sooner, and so it is marked more
// at first. The rest is a snowball.

import { random } from "../shared/kit.ts";

export interface Setup {
  /** Long branch over short, seconds to walk the short one, ants a second setting out. */
  ratio: number;
  short: number;
  rate: number;
  k: number;
  n: number;
  /** Share of the marks gone each second (the measured ants': nearly none). */
  fades: number;
  /** Second at which the short branch is opened. */
  opens: number;
}
export const choose = (s: number, l: number, q: Setup): number => {
  const a = (q.k + s) ** q.n;
  return a / (a + (q.k + l) ** q.n);
};
export interface Walker {
  branch: 0 | 1;
  /** Seconds since it stepped onto the branch, and which way: +1 to the food. */
  at: number;
  way: 1 | -1;
}
export class Bridge {
  setup: Setup;
  /** Marks at the nest's fork and at the food's: short, long. */
  nest: [number, number] = [0, 0];
  food: [number, number] = [0, 0];
  walkers: Walker[] = [];
  time = 0;
  /** Of the last hundred or so crossings, the share by the short branch. */
  share = 0.5;
  crossings = 0;
  private due = 0;
  private rand: () => number;
  constructor(setup: Setup, seed: number) {
    this.setup = setup;
    this.rand = random(seed);
  }
  long(branch: 0 | 1): number {
    return this.setup.short * (branch === 0 ? 1 : this.setup.ratio);
  }
  private set(way: 1 | -1): void {
    const fork = way === 1 ? this.nest : this.food;
    const open = this.time >= this.setup.opens;
    const branch = open && this.rand() < choose(fork[0], fork[1], this.setup) ? 0 : 1;
    fork[branch]++;
    this.crossings++;
    this.share += ((branch === 0 ? 1 : 0) - this.share) / Math.min(this.crossings, 100);
    this.walkers.push({ branch, at: 0, way });
  }
  step(dt: number): void {
    this.time += dt;
    this.due += dt * this.setup.rate;
    while (this.due >= 1) {
      this.due--;
      this.set(1);
    }
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!;
      w.at += dt;
      if (w.at < this.long(w.branch)) continue;
      // Off the branch: it marks the fork it comes to, and, if that is the food, turns round.
      (w.way === 1 ? this.food : this.nest)[w.branch]++;
      this.walkers[i] = this.walkers[this.walkers.length - 1]!;
      this.walkers.pop();
      if (w.way === 1) this.set(-1);
    }
    const stay = Math.exp(-this.setup.fades * dt);
    for (const f of [this.nest, this.food]) for (const b of [0, 1] as const) f[b] *= stay;
  }
}
