// The lens on the bench as something to change: glasses (runs of surfaces
// with no air between) that can be slid, bent, added and taken away. No
// drawing here.

import { ideal, irisFor, sag, type Surface, vertices } from "../shared/lens.ts";

/** Ordinary glasses to choose from: index and Abbe number. */
export const GLASSES: [string, number, number][] = [
  ["crown BK7", 1.517, 64.2],
  ["dense crown SK16", 1.62, 60.3],
  ["flint F2", 1.62, 36.4],
  ["dense flint SF5", 1.673, 32.2],
  ["lanthanum LaK9", 1.691, 54.7],
  ["heavy flint SF6", 1.805, 25.4],
];

export class Bench {
  lens: Surface[];
  /** The surface picked, or −1. */
  picked = -1;

  constructor(lens: Surface[]) {
    this.lens = lens.map((f) => ({ ...f }));
  }

  /** The first and last surface of the glass (or iris) that surface i belongs to. */
  part(i: number): [number, number] {
    const l = this.lens;
    let a = i;
    while (a > 0 && l[a - 1]!.n > 1) a--;
    let b = i;
    while (l[b]!.n > 1 && b + 1 < l.length) b++;
    return [a, b];
  }

  /** Slides a glass along the axis by `dz`, as far as its neighbours let it. */
  slide(i: number, dz: number): void {
    const l = this.lens;
    const [a, b] = this.part(i);
    const gap = 0.1;
    if (a === 0) {
      // The first glass: everything else is what moves, relative to it.
      if (b + 1 < l.length) l[b]!.t = Math.max(this.clear(b, gap), l[b]!.t - dz);
      return;
    }
    let move = Math.max(dz, this.clear(a - 1, gap) - l[a - 1]!.t);
    if (b + 1 < l.length) move = Math.min(move, l[b]!.t - this.clear(b, gap));
    l[a - 1]!.t += move;
    if (b + 1 < l.length) l[b]!.t -= move;
  }

  /** The least air after surface i for its rim and the next one's not to touch. */
  private clear(i: number, gap: number): number {
    const f = this.lens[i]!;
    const g = this.lens[i + 1]!;
    const h = Math.min(f.d, g.d) / 2;
    return Math.max(gap, gap + sag(f.r, h) - sag(g.r, h));
  }

  /** Bends a surface: changes its curvature (1/mm), keeping it no steeper than a hemisphere over its width. */
  bend(i: number, by: number): void {
    const f = this.lens[i];
    if (!f || f.stop) return;
    const most = 1 / (0.62 * f.d);
    const c = Math.max(-most, Math.min(most, (f.r === 0 ? 0 : 1 / f.r) + by));
    f.r = Math.abs(c) < 1e-4 ? 0 : 1 / c;
    // Keep glass between the faces at the rim, and air between glasses.
    for (const k of [i - 1, i]) {
      const p = this.lens[k];
      const q = this.lens[k + 1];
      if (!p || !q) continue;
      const h = Math.min(p.d, q.d) / 2;
      p.t = Math.max(p.t, (p.n > 1 ? 0.6 : 0.1) + sag(p.r, h) - sag(q.r, h), p.n > 1 ? 0.6 : 0.1);
    }
  }

  /** Puts a new glass behind the picked one (or at the back): converging or diverging. */
  add(converging: boolean): void {
    const l = this.lens;
    const at = this.picked >= 0 ? this.part(this.picked)[1] : l.length - 1;
    const before = l[at]!;
    const d = Math.min(24, before.d);
    const r = converging ? 60 : -60;
    const room = before.t;
    const first: Surface = { r, t: converging ? 4 : 1.2, n: converging ? 1.62 : 1.62, V: converging ? 60.3 : 36.4, d };
    const second: Surface = { r: -r, t: at === l.length - 1 ? 0 : Math.max(0.5, room - 6), n: 1, V: 0, d };
    before.t = 3;
    l.splice(at + 1, 0, first, second);
    this.picked = at + 1;
    for (const k of [at, at + 1, at + 2]) this.bend(k, 0);
  }

  /** Takes the picked glass out (the iris, and the last glass, stay). */
  remove(): void {
    const l = this.lens;
    if (this.picked < 0 || l[this.picked]!.stop) return;
    const [a, b] = this.part(this.picked);
    if (l.length - (b - a + 1) < 3) return;
    const room = l.slice(a, b + 1).reduce((s, f) => s + f.t, 0);
    l.splice(a, b - a + 1);
    if (a > 0 && a < l.length) l[a - 1]!.t += room;
    else if (a === l.length) l[a - 1]!.t = 0;
    this.picked = -1;
  }

  /** The next glass in the catalogue for the picked element. */
  reglass(): string {
    const f = this.lens[this.picked];
    if (!f) return "";
    const k = f.n > 1 ? this.picked : this.picked - 1;
    const g = this.lens[k];
    if (!g || g.n <= 1) return "";
    const now = GLASSES.findIndex(([, n, V]) => Math.abs(n - g.n) < 0.012 && Math.abs(V - g.V) < 4);
    const [name, n, V] = GLASSES[(now + 1) % GLASSES.length]!;
    g.n = n;
    g.V = V;
    return name;
  }

  /** The surface whose face passes nearest a point (z along the axis, y up), within `reach` mm. */
  near(z: number, y: number, reach: number): number {
    const at = vertices(this.lens);
    let best = -1;
    let close = reach;
    this.lens.forEach((f, i) => {
      if (Math.abs(y) > f.d / 2 + 1.5) return;
      const d = Math.abs(z - at[i]! - sag(f.r, Math.min(Math.abs(y), f.d / 2)));
      if (d < close) {
        close = d;
        best = i;
      }
    });
    return best;
  }

  /** Whether it makes a picture at all: it brings light to a focus behind itself. */
  works(fNumber: number): boolean {
    const p = ideal(this.lens);
    return Number.isFinite(p.focal) && p.focal > 3 && p.focal < 2000 && p.back > 0.5 && irisFor(this.lens, fNumber) > 0.05;
  }
}
