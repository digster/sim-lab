// The minimum-curvature line (the Minimum Curvature algorithm, and where the
// Minimum Lap Time algorithm starts from): the line that bends least, summed over the
// lap. With every point on its station's normal, p_i = c_i + α_i n_i, the
// bend at each point is (near enough, for evenly spaced points) its second
// difference d_i = p_{i−1} − 2 p_i + p_{i+1}, so the line minimises
//
//     J(α) = Σ |d_i|²,   d = e + M α,   e_i = c_{i−1} − 2 c_i + c_{i+1}
//
// with every α_i within the track's room: a quadratic in a box. Each α_i
// appears in three of the second differences, so J along α_i alone is a
// parabola: its lowest point, clamped to the track, is the update
// (projected Gauss-Seidel), swept round the lap until nothing moves. A
// fourth difference spreads slowly, though: from a straight start the
// sweeps took 100,000 to 200,000 rounds, the long, gentle part of the line
// settling last. So it is solved coarse first (multilevel): on every 4th
// station, and on every 4th of those below that, each level's line
// interpolated up as the next one's start, where only the short details
// are left for the sweeps.
//
// Corners are taken as wide as the track allows (out, in to the apex, out
// again), so the car can carry the most speed through them: the classic
// racing line, and close to the fastest where grip, not power, limits the
// car.

import { type Finder } from "./finder.ts";
import { curvatures, linePoints, type Stations } from "./track.ts";

/** Every 4th station of a set (centre points and normals), with the same room. */
function coarser(st: Stations): Stations {
  const pick = <T,>(a: T[]): T[] => a.filter((_, i) => i % 4 === 0);
  const centre = pick(st.centre);
  return { centre, normal: pick(st.normal), count: centre.length, room: st.room };
}

/** Projected Gauss-Seidel sweeps of J over offsets `alpha` (changed in place) until the largest change is below `tol` or `most` sweeps; returns the sweeps done. */
function settle(st: Stations, alpha: number[], tol: number, most: number): number {
  const n = st.count;
  for (let sweep = 1; sweep <= most; sweep++) {
    const p = linePoints(st, alpha);
    const at = (k: number) => p[((k % n) + n) % n]!;
    let biggest = 0;
    for (let i = 0; i < n; i++) {
      const m = st.normal[i]!;
      const self: [number, number] = [p[i]![0] - m[0] * alpha[i]!, p[i]![1] - m[1] * alpha[i]!];
      const dd = (a: [number, number], b: [number, number], c: [number, number]): [number, number] => [a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]];
      // The three second differences touching point i, without its offset's share (+α n, −2α n, +α n).
      const A = dd(at(i - 2), at(i - 1), self);
      const B = dd(at(i - 1), self, at(i + 1));
      const C = dd(self, at(i + 1), at(i + 2));
      const proj = (v: [number, number]): number => v[0] * m[0] + v[1] * m[1];
      const best = -(proj(A) - 2 * proj(B) + proj(C)) / 6;
      const next = Math.max(-st.room, Math.min(st.room, best));
      biggest = Math.max(biggest, Math.abs(next - alpha[i]!));
      alpha[i] = next;
      p[i] = [self[0] + m[0] * next, self[1] + m[1] * next];
    }
    if (biggest < tol) return sweep;
  }
  return most;
}

/** Solves on a coarser copy first (while there are more than 40 stations), then settles this level from it. */
function multilevel(st: Stations, tol: number): { alpha: number[]; sweeps: number } {
  let alpha = new Array<number>(st.count).fill(0);
  let sweeps = 0;
  if (st.count > 40) {
    const coarse = coarser(st);
    const below = multilevel(coarse, tol);
    sweeps += below.sweeps;
    // Up: between coarse stations k and k+1 (fine 4k and 4k+4), in a straight line.
    alpha = alpha.map((_, i) => {
      const k = Math.floor(i / 4);
      const t = (i % 4) / 4;
      return below.alpha[k % coarse.count]! * (1 - t) + below.alpha[(k + 1) % coarse.count]! * t;
    });
  }
  sweeps += settle(st, alpha, tol, 400000);
  return { alpha, sweeps };
}

export class MinimumCurvature implements Finder {
  alpha: number[] = [];
  private st: Stations | null = null;
  private sweeps = 0;
  private started = false;
  private done = false;

  reset(st: Stations): void {
    this.st = st;
    this.alpha = new Array(st.count).fill(0);
    this.sweeps = 0;
    this.started = false;
    this.done = false;
  }

  /**
   * The multilevel solve to 0.1 mm first (a fraction of a second), then
   * more sweeps a few milliseconds at a time until no offset moves by
   * 1 µm (the line seen settling).
   */
  iterate(ms = 1e9): boolean {
    if (!this.started) {
      const { alpha, sweeps } = multilevel(this.st!, 1e-4);
      this.alpha = alpha;
      this.sweeps = sweeps;
      this.started = true;
      return false;
    }
    const until = performance.now() + ms;
    while (!this.done && performance.now() < until) {
      const done = settle(this.st!, this.alpha, 1e-6, 200);
      this.sweeps += done;
      if (done < 200) this.done = true;
    }
    return this.done;
  }

  note(): string {
    const total = this.st ? curvatures(linePoints(this.st, this.alpha)).reduce((s, k) => s + k * k, 0) : 0;
    return `${this.done ? "settled" : "settling"}, ${this.sweeps} sweeps: Σκ² ${total.toExponential(2)}`;
  }
}

