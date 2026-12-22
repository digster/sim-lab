// Optimal transport: of all the ways to rearrange even light into the
// picture, the one that moves it least (Schwartzburg et al., 2014, shaped
// glass with it).
//
// Brenier's theorem (1991) says that way is always the gradient of a convex
// function, T = ∇u, which is just what glass can do: it sends light by its
// slopes, and slopes are a gradient. Nothing is lost turning the map into a
// surface. Matching the light means the map must squeeze area by the
// brightness it lands on, the Monge-Ampère equation,
//
//   u_xx u_yy − u_xy² = 1 / g(∇u).
//
// With u = |x|²/2 + v it is solved by repeated Poisson equations: measure by
// how much each square is off, as a logarithm, and correct v by the
// function whose Laplacian is that. The picture is shown to it blurred at
// first and sharpened round by round, so the large moves come before the
// small ones.

import { blur, M, N, poisson, sculpt } from "../shared/optics.ts";
import type { Solver } from "../shared/solver.ts";
import { sample } from "../shared/target.ts";

/** The least blur (pixels) the picture is shown with: detail as fine as the grid itself makes the corners jitter. */
const SHARPEST = 0.8;

export class Transport implements Solver {
  readonly h = new Float64Array(M * M);
  readonly v = new Float64Array(M * M);
  readonly px = new Float64Array(M * M);
  readonly py = new Float64Array(M * M);
  rounds = 0;
  worst = 0;
  private sharp: Float32Array;
  private seen: Float32Array;
  private D: number;
  private pace: number;
  private r = new Float64Array(M * M);
  private fix = new Float64Array(M * M);
  private sigma = 12;

  constructor(g: Float32Array, D: number, pace: number) {
    this.sharp = g;
    this.D = D;
    this.pace = pace;
    this.seen = new Float32Array(g);
    blur(this.seen, this.sigma, N);
  }

  iterate(): void {
    const { v, r, fix, px, py } = this;
    if (this.sigma > SHARPEST) {
      this.sigma = Math.max(SHARPEST, this.sigma * 0.9);
      this.seen.set(this.sharp);
      blur(this.seen, this.sigma, N);
    }
    const n2 = N * N;
    this.worst = 0;
    // A value beyond the rim is its mirror image inside.
    const at = (i: number, j: number): number => v[(j < 0 ? -j : j > N ? 2 * N - j : j) * M + (i < 0 ? -i : i > N ? 2 * N - i : i)]!;
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const k = j * M + i;
        const inner = i > 0 && j > 0 && i < N && j < N;
        const c = v[k]!;
        const l = inner ? v[k - 1]! : at(i - 1, j);
        const e = inner ? v[k + 1]! : at(i + 1, j);
        const b = inner ? v[k - M]! : at(i, j - 1);
        const t = inner ? v[k + M]! : at(i, j + 1);
        const xx = 1 + (e - 2 * c + l) * n2;
        const yy = 1 + (t - 2 * c + b) * n2;
        const xy = inner ? ((v[k + M + 1]! - v[k + M - 1]! - v[k - M + 1]! + v[k - M - 1]!) * n2) / 4 : 0;
        const det = Math.max(xx, 0.02) * Math.max(yy, 0.02) - xy * xy;
        const x = (px[k] = i / N + (e - l) * (N / 2));
        const y = (py[k] = j / N + (t - b) * (N / 2));
        const off = -Math.log(Math.max(det, 0.02) * sample(this.seen, x, y));
        this.worst = Math.max(this.worst, Math.abs(off));
        r[k] = off;
      }
    }
    poisson(r, fix);
    for (let k = 0; k < v.length; k++) v[k] = v[k]! + this.pace * fix[k]!;
    this.rounds++;
    sculpt(px, py, this.D, this.h);
  }
}
