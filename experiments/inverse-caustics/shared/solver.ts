// What a way of shaping the glass gives the sketch.

import { blur, EDGE, N, shine, slopes, trace, M, WALL } from "./optics.ts";

export interface Solver {
  /** The glass so far: heights at the corners. */
  readonly h: Float64Array;
  /** Improves it by one round. */
  iterate(): void;
  readonly rounds: number;
}
/** Builds a solver for the wanted light `g` (N × N, average 1) on a wall `D` away. */
export type MakeSolver = (g: Float32Array, D: number, params: Record<string, number | boolean | string>) => Solver;

const sx = new Float64Array(M * M);
const sy = new Float64Array(M * M);
export const px = new Float64Array(M * M);
export const py = new Float64Array(M * M);

/** The picture a glass really makes on the wall, by Snell's law, smeared by the sun's disc (`sigma` pixels). Leaves where each corner's light lands in px, py. */
export function render(h: Float64Array, D: number, sigma: number, out: Float32Array): void {
  slopes(h, sx, sy);
  trace(h, sx, sy, D, px, py);
  shine(px, py, out);
  blur(out, sigma);
}

/** How far a wall's picture is from the wanted light: the average difference over the average light (0 is perfect), and the correlation of the two (1 is perfect). */
export function score(wall: Float32Array, g: Float32Array): { error: number; match: number } {
  let e = 0;
  let a = 0;
  let b = 0;
  let aa = 0;
  let bb = 0;
  let ab = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const p = wall[(j + EDGE) * WALL + i + EDGE]!;
      const q = g[j * N + i]!;
      e += Math.abs(p - q);
      a += p;
      b += q;
      aa += p * p;
      bb += q * q;
      ab += p * q;
    }
  }
  const n = N * N;
  return { error: e / b, match: (ab - (a * b) / n) / Math.sqrt((aa - (a * a) / n) * (bb - (b * b) / n) || 1) };
}
