// Morphing a mesh (Matt Ferraro, 2021, after Yue et al., 2014).
//
// Lay a grid over the wall, one square for each square of glass. Every
// square of glass carries the same light, so each of the wall's squares
// must be sized to deserve it: small where the picture is bright, large
// where it is dark. Each round measures how much light every square asks
// for, against its share,
//
//   excess = (picture under it) × (its area) − 1,
//
// spreads that out with a Poisson equation, ∇²φ = excess, and moves the
// corners down φ's slope: squares that ask for too much shrink, their
// neighbours give or take the room. When the grid has settled, its corners
// are where the light should land, and `sculpt` finds the glass.

import { M, N, poisson, sculpt } from "../shared/optics.ts";
import type { Solver } from "../shared/solver.ts";
import { sample } from "../shared/target.ts";

export class Morph implements Solver {
  readonly h = new Float64Array(M * M);
  rounds = 0;
  /** The grid on the wall. */
  readonly px = new Float64Array(M * M);
  readonly py = new Float64Array(M * M);
  /** The largest excess in the last round. */
  worst = 0;
  private g: Float32Array;
  private D: number;
  private pace: number;
  private excess = new Float64Array(M * M);
  private phi = new Float64Array(M * M);

  constructor(g: Float32Array, D: number, pace: number) {
    this.g = g;
    this.D = D;
    this.pace = pace;
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        this.px[j * M + i] = i / N;
        this.py[j * M + i] = j / N;
      }
    }
  }

  iterate(): void {
    const { px, py, g, excess, phi } = this;
    excess.fill(0);
    this.worst = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * M + i;
        const b = a + 1;
        const c = a + M;
        const d = c + 1;
        // The square's area from its diagonals, and the picture at its middle.
        const area = 0.5 * ((px[d]! - px[a]!) * (py[c]! - py[b]!) - (px[c]! - px[b]!) * (py[d]! - py[a]!)) * N * N;
        const x = (px[a]! + px[b]! + px[c]! + px[d]!) / 4;
        const y = (py[a]! + py[b]! + py[c]! + py[d]!) / 4;
        const e = area * sample(g, x, y) - 1;
        this.worst = Math.max(this.worst, Math.abs(e));
        // Capped, so one square that asks for ten times its share cannot tear the grid.
        const q = Math.max(-1, Math.min(1.5, e)) / 4;
        excess[a] = excess[a]! + q;
        excess[b] = excess[b]! + q;
        excess[c] = excess[c]! + q;
        excess[d] = excess[d]! + q;
      }
    }
    // Rim and corner nodes heard from two squares or one, not four.
    for (let i = 0; i < M; i++) {
      for (const k of [i, N * M + i]) excess[k] = excess[k]! * 2;
      for (const k of [i * M, i * M + N]) excess[k] = excess[k]! * 2;
    }
    poisson(excess, phi);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const k = j * M + i;
        if (i > 0 && i < N) px[k] = px[k]! - this.pace * (phi[k + 1]! - phi[k - 1]!) * (N / 2);
        if (j > 0 && j < N) py[k] = py[k]! - this.pace * (phi[k + M]! - phi[k - M]!) * (N / 2);
      }
    }
    this.rounds++;
    sculpt(px, py, this.D, this.h);
  }
}
