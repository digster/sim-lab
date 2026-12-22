// Desire paths (Helbing, Keltsch and Molnar, "Modelling the evolution of human
// trail systems", 1997). People cross a lawn from gate to gate. Each step
// wears the grass a little, and worn ground is easier to walk on; so each
// person goes partly straight for where they want to be and partly where the
// ground nearby has been worn. Grass grows back. Nobody plans the paths that
// are left, and they are better than those most planners draw.

import { clamp, random } from "../shared/kit.ts";

export const W = 192;
export const H = 120;
export interface Habits {
  people: number;
  /** How strongly worn ground draws, how far it is noticed (squares), and speed (squares a tick). */
  draw: number;
  notice: number;
  /** Wear of a footstep, and ticks in which grass grows back. */
  wear: number;
  heals: number;
}
export interface Gate {
  x: number;
  y: number;
}
export class Ground {
  worn = new Float32Array(W * H);
  /** How attractive each place is: the wear round it, the nearer the more. */
  lure = new Float32Array(W * H);
  /** Beds and ponds: not to be walked on. */
  shut = new Uint8Array(W * H);
  gates: Gate[];
  x: Float32Array;
  y: Float32Array;
  to: Int16Array;
  from: Int16Array;
  /** Distance walked since the last gate, and sideways bias when blocked. */
  gone: Float32Array;
  hand: Int8Array;
  tick = 0;
  /** Walked over straight, of trips that ended lately. */
  detour = 1;
  trips = 0;
  count: number;
  private rand: () => number;
  constructor(gates: Gate[], people: number, seed = 1) {
    this.gates = gates;
    this.rand = random(seed);
    this.count = people;
    this.x = new Float32Array(people);
    this.y = new Float32Array(people);
    this.to = new Int16Array(people);
    this.from = new Int16Array(people);
    this.gone = new Float32Array(people);
    this.hand = new Int8Array(people);
    for (let i = 0; i < people; i++) {
      this.set(i, Math.floor(this.rand() * gates.length));
      // Some way along already, so that they do not all set out together.
      const g = this.gates[this.to[i]!]!;
      const s = this.rand();
      this.x[i]! += (g.x - this.x[i]!) * s;
      this.y[i]! += (g.y - this.y[i]!) * s;
      this.gone[i] = -1;
    }
  }
  private set(i: number, at: number): void {
    const n = this.gates.length;
    const g = this.gates[at]!;
    this.x[i] = g.x;
    this.y[i] = g.y;
    this.from[i] = at;
    this.to[i] = (at + 1 + Math.floor(this.rand() * (n - 1))) % n;
    this.gone[i] = 0;
    this.hand[i] = this.rand() < 0.5 ? 1 : -1;
  }
  /** Spreads the wear by e^(−distance/notice), distance taken along the squares, in four runs over the grid. */
  private smell(notice: number): void {
    const { lure } = this;
    lure.set(this.worn);
    const k = Math.exp(-1 / notice);
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let s = 0;
      const back = new Float32Array(W);
      for (let x = W - 1; x >= 0; x--) {
        back[x] = s;
        s = (s + lure[row + x]!) * k;
      }
      s = 0;
      for (let x = 0; x < W; x++) {
        const v = lure[row + x]!;
        lure[row + x] = v + s + back[x]!;
        s = (s + v) * k;
      }
    }
    const back = new Float32Array(H);
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = H - 1; y >= 0; y--) {
        back[y] = s;
        s = (s + lure[y * W + x]!) * k;
      }
      s = 0;
      for (let y = 0; y < H; y++) {
        const v = lure[y * W + x]!;
        lure[y * W + x] = v + s + back[y]!;
        s = (s + v) * k;
      }
    }
  }
  private closed(x: number, y: number): boolean {
    return x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || this.shut[Math.floor(y) * W + Math.floor(x)] === 1;
  }
  step(h: Habits): void {
    this.tick++;
    if (this.tick % 4 === 1) this.smell(h.notice);
    const { x, y, lure, worn, rand } = this;
    const heal = 1 / h.heals;
    for (let i = this.tick & 7; i < worn.length; i += 8) worn[i]! *= 1 - 8 * heal;
    for (let i = 0; i < this.count; i++) {
      const g = this.gates[this.to[i]!]!;
      const dx = g.x - x[i]!;
      const dy = g.y - y[i]!;
      const d = Math.hypot(dx, dy);
      if (d < 1.6) {
        const a = this.gates[this.from[i]!]!;
        const straight = Math.hypot(a.x - g.x, a.y - g.y);
        if (this.gone[i]! > 0 && straight > 5) {
          this.detour += ((this.gone[i]! + d) / straight - this.detour) * 0.01;
          this.trips++;
        }
        this.set(i, this.to[i]!);
        continue;
      }
      // The slope of the lure, a couple of squares either way.
      const c = clamp(Math.floor(x[i]!), 3, W - 4);
      const r = clamp(Math.floor(y[i]!), 3, H - 4);
      const at = r * W + c;
      let gx = lure[at + 2]! - lure[at - 2]! + 0.5 * (lure[at + 3 + W]! - lure[at - 3 + W]! + lure[at + 3 - W]! - lure[at - 3 - W]!);
      let gy = lure[at + 2 * W]! - lure[at - 2 * W]! + 0.5 * (lure[at + 3 * W + 1]! - lure[at - 3 * W + 1]! + lure[at + 3 * W - 1]! - lure[at - 3 * W - 1]!);
      // Against how much there is, so that it is a matter of direction and not of how worn all is.
      const s = (h.draw * 3) / (lure[at]! + 1.5);
      gx *= s;
      gy *= s;
      const l = Math.hypot(gx, gy);
      if (l > 1.6) {
        gx *= 1.6 / l;
        gy *= 1.6 / l;
      }
      let ex = dx / d + gx + 0.1 * (rand() - 0.5);
      let ey = dy / d + gy + 0.1 * (rand() - 0.5);
      // Never quite away from where they want to be.
      const on = (ex * dx + ey * dy) / d;
      if (on < 0.35) {
        ex += (dx / d) * (0.35 - on);
        ey += (dy / d) * (0.35 - on);
      }
      const m = Math.hypot(ex, ey) || 1;
      ex /= m;
      ey /= m;
      const go = 0.5;
      let nx = x[i]! + ex * go;
      let ny = y[i]! + ey * go;
      // (Whoever a pond has just been dug under wades out.)
      if (this.closed(nx, ny) && !this.closed(x[i]!, y[i]!)) {
        // Along the edge of the bed, keeping to one hand.
        const a = Math.atan2(dy, dx);
        for (let k = 1; k < 12; k++) {
          const b = a + this.hand[i]! * k * 0.27;
          nx = x[i]! + Math.cos(b) * go;
          ny = y[i]! + Math.sin(b) * go;
          if (!this.closed(nx, ny)) break;
        }
        if (this.closed(nx, ny)) {
          this.hand[i] = -this.hand[i]! as 1 | -1;
          continue;
        }
      }
      if (this.gone[i]! >= 0) this.gone[i]! += Math.hypot(nx - x[i]!, ny - y[i]!);
      x[i] = nx;
      y[i] = ny;
      const w = Math.floor(ny) * W + Math.floor(nx);
      worn[w]! += h.wear * (1 - worn[w]!);
    }
  }
  /** Squares of bare path. */
  bare(over = 0.3): number {
    let n = 0;
    for (const v of this.worn) if (v > over) n++;
    return n;
  }
}
export const LAWNS: Record<string, Gate[]> = {
  "Four corners": [{ x: 14, y: 12 }, { x: W - 14, y: 12 }, { x: W - 14, y: H - 12 }, { x: 14, y: H - 12 }],
  "Three gates": [{ x: 20, y: 100 }, { x: 172, y: 100 }, { x: 96, y: 14 }],
  "Six gates": Array.from({ length: 6 }, (_, i) => ({ x: W / 2 + 80 * Math.cos((i / 6) * 6.283 + 0.3), y: H / 2 + 48 * Math.sin((i / 6) * 6.283 + 0.3) })),
  "A campus": [{ x: 12, y: 60 }, { x: 60, y: 10 }, { x: 150, y: 14 }, { x: 182, y: 70 }, { x: 130, y: 108 }, { x: 48, y: 106 }, { x: 98, y: 58 }],
};
