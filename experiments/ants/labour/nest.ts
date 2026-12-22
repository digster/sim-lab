// Who does what, with nobody in charge (Bonabeau, Theraulaz and Deneubourg,
// 1996). Each job left undone cries louder: brood get hungry, rubbish piles
// up, stores run down. Each ant has, for each job, a threshold: how loud the
// cry must be before she minds. An idle ant that meets a cry s takes up the
// job with chance
//
//   s² / (s² + θ²).
//
// The low-threshold ones go first, and by working keep the cry from reaching
// anyone else's. Take them away, and it grows until others mind too.
//
// If doing a job makes an ant mind it sooner, and not doing it later (θ falls
// and rises), ants that began alike end up as nurses, cleaners and foragers.

import { clamp, gaussian, random } from "../shared/kit.ts";

export const JOBS = ["nursing", "cleaning", "foraging"] as const;
export interface Rules {
  /** How fast each cry grows with nobody at it (a second), for the whole nest. */
  needs: [number, number, number];
  /** Chance a second of leaving off, and how unlike ants are to begin with (0…1). */
  tires: number;
  unlike: number;
  /** How much a second of doing a job lowers its threshold; the others go up by a third of that. */
  learns: number;
}
const MOST = 100;
export class Nest {
  readonly count: number;
  /** Thresholds, ant by ant and job by job; what each is doing (−1: nothing); which are still here. */
  theta: Float32Array;
  doing: Int8Array;
  here: Uint8Array;
  /** Seconds each has spent on each job, fading over some minutes. */
  spent: Float32Array;
  cry: [number, number, number] = [10, 10, 10];
  at: [number, number, number] = [0, 0, 0];
  rules: Rules;
  time = 0;
  switches = 0;
  rand: () => number;
  constructor(count: number, rules: Rules, seed = 1) {
    this.count = count;
    this.rules = rules;
    this.rand = random(seed);
    this.theta = Float32Array.from({ length: count * 3 }, () => clamp(30 * Math.exp(rules.unlike * 1.2 * gaussian(this.rand)), 1, MOST));
    this.doing = new Int8Array(count).fill(-1);
    this.here = new Uint8Array(count).fill(1);
    this.spent = new Float32Array(count * 3);
  }
  living(): number {
    return this.here.reduce((a, b) => a + b, 0);
  }
  step(dt: number): void {
    this.time += dt;
    const { rand, rules, theta, spent } = this;
    this.at = [0, 0, 0];
    for (let i = 0; i < this.count; i++) if (this.here[i] && this.doing[i]! >= 0) this.at[this.doing[i]!]!++;
    for (let j = 0; j < 3; j++) {
      // A hand at work quiets the cry by one a second, in a nest of a hundred.
      this.cry[j] = clamp(this.cry[j]! + dt * (rules.needs[j]! - (100 * this.at[j]!) / this.count / 10), 0, MOST);
    }
    const fade = Math.exp(-dt / 300);
    for (let i = 0; i < this.count; i++) {
      if (!this.here[i]) continue;
      const d = this.doing[i]!;
      for (let j = 0; j < 3; j++) {
        const k = i * 3 + j;
        spent[k] = spent[k]! * fade + (j === d ? dt : 0);
        if (rules.learns > 0) theta[k] = clamp(theta[k]! + (j === d ? -rules.learns : rules.learns / 3) * dt, 1, MOST);
      }
      if (d >= 0) {
        if (rand() < rules.tires * dt) this.doing[i] = -1;
        continue;
      }
      // Idle, she comes across the jobs in no particular order.
      const first = Math.floor(rand() * 3);
      for (let q = 0; q < 3; q++) {
        const j = (first + q) % 3;
        const s = this.cry[j]!;
        const t = theta[i * 3 + j]!;
        if (rand() < ((s * s) / (s * s + t * t)) * dt) {
          this.doing[i] = j;
          break;
        }
      }
    }
  }
  /** How set in their ways they are: 0 if all do everything alike, 1 if each does one thing. */
  division(): number {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      if (!this.here[i]) continue;
      const [a, b, c] = [this.spent[i * 3]!, this.spent[i * 3 + 1]!, this.spent[i * 3 + 2]!];
      const all = a + b + c;
      if (all < 5) continue;
      sum += (1.5 * (a * a + b * b + c * c)) / (all * all) - 0.5;
      n++;
    }
    return n ? sum / n : 0;
  }
  /** The job each has done most of lately. */
  calling(i: number): number {
    const s = this.spent.subarray(i * 3, i * 3 + 3);
    return s[0]! + s[1]! + s[2]! < 3 ? -1 : s[0]! >= s[1]! && s[0]! >= s[2]! ? 0 : s[1]! >= s[2]! ? 1 : 2;
  }
  /** Takes away those who mostly do one job (or gives them back). */
  remove(job: number): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      if (this.here[i] && this.calling(i) === job) {
        this.here[i] = 0;
        this.doing[i] = -1;
        n++;
      }
    }
    return n;
  }
  restore(): void {
    this.here.fill(1);
  }
}
