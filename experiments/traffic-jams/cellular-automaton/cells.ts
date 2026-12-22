// Traffic as a row of cells (Nagel and Schreckenberg, 1992). A cell is 7.5 m,
// room for one car; a step is a second; speeds are whole numbers of cells.
// Every step each driver, all at once:
//
//   1. goes one faster, if below the limit;
//   2. slows down to the gap ahead;
//   3. now and then slows by one for no reason (with chance p);
//   4. drives on.
//
// Leave out rule 3 and jams never form. A slow start (a stopped car pulling
// away with less eagerness) makes them last.

import { random } from "../shared/kit.ts";

export const CELL = 7.5;
export class Cells {
  readonly length: number;
  readonly count: number;
  /** Cell and speed of each car, in order round the road. */
  at: Int32Array;
  v: Int32Array;
  /** Cells each moved in the last step. */
  top: number;
  dawdle: number;
  sluggish: number;
  brake: Int32Array;
  time = 0;
  private rand: () => number;
  constructor(length: number, count: number, top = 5, dawdle = 0.25, sluggish = 0.25, seed = 4) {
    this.length = length;
    this.count = Math.min(count, length);
    this.at = Int32Array.from({ length: this.count }, (_, i) => Math.floor((i * length) / this.count));
    this.v = new Int32Array(this.count).fill(Math.min(top, Math.max(0, Math.floor(length / Math.max(1, this.count)) - 1)));
    this.top = top;
    this.dawdle = dawdle;
    this.sluggish = sluggish;
    this.brake = new Int32Array(this.count);
    this.rand = random(seed);
  }
  gap(i: number): number {
    const next = this.at[(i + 1) % this.count]!;
    return (this.count === 1 ? this.length : (next - this.at[i]! + this.length) % this.length || this.length) - 1;
  }
  step(): void {
    const n = this.count;
    const gaps = Array.from({ length: n }, (_, i) => this.gap(i));
    for (let i = 0; i < n; i++) {
      const stood = this.v[i] === 0;
      let v = Math.min(this.v[i]! + 1, this.top, gaps[i]!);
      if (this.rand() < (stood ? this.sluggish : this.dawdle)) v = Math.max(0, v - 1);
      if (this.brake[i]! > 0) {
        this.brake[i]!--;
        v = 0;
      }
      this.v[i] = v;
    }
    for (let i = 0; i < n; i++) this.at[i] = (this.at[i]! + this.v[i]!) % this.length;
    this.time++;
  }
  mean(): number {
    return this.count ? this.v.reduce((a, b) => a + b, 0) / this.count : 0;
  }
  /** Cars past a place in an hour. */
  flow(): number {
    return (this.mean() * this.count * 3600) / this.length;
  }
}
