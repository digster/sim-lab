// Streets that grow with the houses along them (Barthélemy and Flammini,
// "Modeling Urban Street Patterns", 2008, and "Co-evolution of density and
// topology in a simple model of city formation", 2009). A new house wants a
// place that is easy to get to and not too dear. Then it has to be joined up:
// every street end that is nearest to it from its own side grows towards it a
// step at a time, and if two are pulled from two sides, a block closes.

import { gaussian, random } from "../shared/kit.ts";

export interface Wishes {
  /** How much people want a place that much traffic passes, against how much they mind density. */
  access: number;
  /** How choosy they are: 0, anywhere. */
  choosy: number;
}
export const SIZE = 100;
const STEP = 0.8;
export class Town {
  /** Points of streets, and for each its neighbours. */
  x: number[] = [];
  y: number[] = [];
  near: number[][] = [];
  /** Share of all shortest ways that pass each point, 0…1. */
  busy: number[] = [];
  houses: { x: number; y: number; joined: boolean; price: number }[] = [];
  /** Total length of street. */
  length = 0;
  round = 0;
  private rand: () => number;
  private grid = new Map<number, number[]>();
  constructor(seed = 1) {
    this.rand = random(seed);
    this.add(SIZE / 2, SIZE / 2, -1);
  }
  private key(x: number, y: number): number {
    return (Math.floor(x / 4) + 64) * 4096 + Math.floor(y / 4) + 64;
  }
  private add(x: number, y: number, from: number): number {
    const i = this.x.length;
    this.x.push(x);
    this.y.push(y);
    this.near.push([]);
    this.busy.push(from >= 0 ? this.busy[from]! : 1);
    if (from >= 0) this.join(from, i);
    const k = this.key(x, y);
    const list = this.grid.get(k);
    if (list) list.push(i);
    else this.grid.set(k, [i]);
    return i;
  }
  private join(a: number, b: number): void {
    if (a === b || this.near[a]!.includes(b)) return;
    this.near[a]!.push(b);
    this.near[b]!.push(a);
    this.length += Math.hypot(this.x[a]! - this.x[b]!, this.y[a]! - this.y[b]!);
  }
  /** Street points within r of a place. */
  around(x: number, y: number, r: number): number[] {
    const out: number[] = [];
    const n = Math.ceil(r / 4);
    const [a, b] = [Math.floor(x / 4), Math.floor(y / 4)];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of this.grid.get((a + i + 64) * 4096 + b + j + 64) ?? []) if (Math.hypot(this.x[k]! - x, this.y[k]! - y) <= r) out.push(k);
    return out;
  }
  closest(x: number, y: number): [number, number] {
    for (let r = 4; r < 300; r *= 2) {
      let [best, far] = [-1, Infinity];
      for (const k of this.around(x, y, r)) {
        const d = Math.hypot(this.x[k]! - x, this.y[k]! - y);
        if (d < far) [best, far] = [k, d];
      }
      if (best >= 0) return [best, far];
    }
    return [0, Math.hypot(this.x[0]! - x, this.y[0]! - y)];
  }
  density(x: number, y: number): number {
    let n = 0;
    for (const h of this.houses) {
      const d = (h.x - x) ** 2 + (h.y - y) ** 2;
      if (d < 64) n += 1 - d / 64;
    }
    return n;
  }
  /** Looks at a few dozen places and settles in one, likelier the better it is. */
  settle(w: Wishes): void {
    const { rand } = this;
    const spots: { x: number; y: number; worth: number; price: number }[] = [];
    // The town spreads: most look within a stone's throw of a street, wherever that has got to.
    for (let k = 0; k < 40; k++) {
      const at = Math.floor(rand() * this.x.length);
      const x = this.x[at]! + 6 * gaussian(rand);
      const y = this.y[at]! + 6 * gaussian(rand);
      if (x < 1 || y < 1 || x > SIZE - 1 || y > SIZE - 1) continue;
      const [i, d] = this.closest(x, y);
      if (d < 1.4) continue; // on the street itself nothing can be built
      const price = this.density(x, y) / 6;
      spots.push({ x, y, price, worth: w.access * 4 * Math.sqrt(this.busy[i]!) - price - d * 0.09 });
    }
    if (!spots.length) return;
    const top = Math.max(...spots.map((s) => s.worth));
    const odds = spots.map((s) => Math.exp(w.choosy * (s.worth - top)));
    let pick = rand() * odds.reduce((a, b) => a + b, 0);
    const s = spots.find((_, k) => (pick -= odds[k]!) < 0) ?? spots[0]!;
    this.houses.push({ x: s.x, y: s.y, joined: false, price: s.price });
  }
  /** One round of road building. Every house not yet joined pulls the streets round it. */
  build(): void {
    this.round++;
    const pull = new Map<number, [number, number]>();
    for (const h of this.houses) {
      if (h.joined) continue;
      const [first, d0] = this.closest(h.x, h.y);
      // Streets this house can see: points with nothing on a street nearer both to it and to the house.
      const some = this.around(h.x, h.y, Math.min(d0 * 1.9, 24));
      const seen = some.filter((v) => {
        const d = Math.hypot(this.x[v]! - h.x, this.y[v]! - h.y);
        return !some.some((u) => u !== v && Math.hypot(this.x[u]! - h.x, this.y[u]! - h.y) < d && Math.hypot(this.x[u]! - this.x[v]!, this.y[u]! - this.y[v]!) < d);
      });
      for (const v of seen.length ? seen : [first]) {
        const dx = h.x - this.x[v]!;
        const dy = h.y - this.y[v]!;
        const d = Math.hypot(dx, dy);
        if (d <= STEP * 1.3) {
          // The road has come to the house; other ends still on their way may meet it here.
          const i = this.add(h.x, h.y, v);
          for (const u of this.around(h.x, h.y, STEP * 1.6)) if (u !== i && u !== v && seen.includes(u)) this.join(u, i);
          h.joined = true;
          break;
        }
        const p = pull.get(v) ?? [0, 0];
        p[0] += dx / d;
        p[1] += dy / d;
        pull.set(v, p);
      }
    }
    for (const [v, p] of pull) {
      const l = Math.hypot(...p);
      if (l < 0.05) continue;
      const x = this.x[v]! + (p[0] / l) * STEP;
      const y = this.y[v]! + (p[1] / l) * STEP;
      // Onto a street that is there already: join it, do not lay another beside it.
      const [u, d] = this.closest(x, y);
      if (u !== v && d < STEP * 0.6) {
        if (!this.near[v]!.includes(u) && this.near[v]!.every((q) => !this.near[q]!.includes(u))) this.join(v, u);
      } else this.add(x, y, v);
    }
  }
  /** How many shortest ways pass each point (Brandes' method, from so many points taken at random). */
  traffic(sources = 60): void {
    const n = this.x.length;
    const total = new Float64Array(n);
    for (let q = 0; q < Math.min(sources, n); q++) {
      const s = sources >= n ? q : Math.floor(this.rand() * n);
      const far = new Float64Array(n).fill(Infinity);
      const ways = new Float64Array(n);
      const order: number[] = [];
      const before: number[][] = Array.from({ length: n }, () => []);
      far[s] = 0;
      ways[s] = 1;
      // Buckets half a unit deep for a queue.
      const queue: number[][] = [[s]];
      const done = new Uint8Array(n);
      for (let b = 0; b < queue.length; b++) {
        for (let k = 0; k < (queue[b]?.length ?? 0); k++) {
          const i = queue[b]![k]!;
          if (done[i] || Math.floor(far[i]! * 2) !== b) continue;
          done[i] = 1;
          order.push(i);
          for (const j of this.near[i]!) {
            const d = far[i]! + Math.hypot(this.x[i]! - this.x[j]!, this.y[i]! - this.y[j]!);
            if (d < far[j]! - 1e-9) {
              far[j] = d;
              ways[j] = ways[i]!;
              before[j] = [i];
              (queue[Math.floor(d * 2)] ??= []).push(j);
            } else if (Math.abs(d - far[j]!) <= 1e-9 && !before[j]!.includes(i)) {
              ways[j]! += ways[i]!;
              before[j]!.push(i);
            }
          }
        }
      }
      const share = new Float64Array(n);
      for (let k = order.length - 1; k >= 0; k--) {
        const i = order[k]!;
        for (const p of before[i]!) share[p]! += (ways[p]! / ways[i]!) * (1 + share[i]!);
        if (i !== s) total[i]! += share[i]!;
      }
    }
    let top = 1e-9;
    for (const v of total) top = Math.max(top, v);
    for (let i = 0; i < n; i++) this.busy[i] = total[i]! / top;
  }
  /** Closed blocks: by Euler, streets − points + 1 if all hangs together. */
  blocks(): number {
    let edges = 0;
    for (const l of this.near) edges += l.length / 2;
    return edges - this.x.length + 1;
  }
}
