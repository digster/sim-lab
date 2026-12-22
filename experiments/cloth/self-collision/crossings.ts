// Counts where cloth has gone through cloth: edges that pierce a triangle they
// are no part of. Nothing is done about them here; it is to see how good or bad
// the result is.

import type { Fabric } from "../shared/fabric.ts";

export function crossings(f: Fabric): number {
  const { x, triangles: t, edges } = f;
  // Triangles into a grid whose cells are a little larger than they are.
  let cell = 0;
  for (let e = 0; e < f.length.length; e++) cell = Math.max(cell, f.length[e]!);
  cell *= 1.6;
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number, k: number): number => (i + 4096) * 67108864 + (j + 4096) * 8192 + k + 4096;
  const span = (ps: readonly number[], q: number): [number, number] => {
    const v = ps.map((p) => x[3 * p + q]!);
    return [Math.floor(Math.min(...v) / cell), Math.floor(Math.max(...v) / cell)];
  };
  for (let i = 0; i < t.length; i += 3) {
    const ps = [t[i]!, t[i + 1]!, t[i + 2]!];
    const [a, b, c] = [span(ps, 0), span(ps, 1), span(ps, 2)];
    for (let u = a[0]; u <= a[1]; u++) for (let v = b[0]; v <= b[1]; v++) for (let w = c[0]; w <= c[1]; w++) {
      const k = key(u, v, w);
      const l = grid.get(k);
      if (l) l.push(i);
      else grid.set(k, [i]);
    }
  }
  let n = 0;
  for (let e = 0; e < edges.length; e += 2) {
    const [p, q] = [edges[e]!, edges[e + 1]!];
    const seen = new Set<number>();
    const [a, b, c] = [span([p, q], 0), span([p, q], 1), span([p, q], 2)];
    for (let u = a[0]; u <= a[1]; u++) for (let v = b[0]; v <= b[1]; v++) for (let w = c[0]; w <= c[1]; w++) for (const i of grid.get(key(u, v, w)) ?? []) {
      if (seen.has(i)) continue;
      seen.add(i);
      const [r, s, o] = [t[i]!, t[i + 1]!, t[i + 2]!];
      if (r === p || r === q || s === p || s === q || o === p || o === q) continue;
      if (pierces(x, 3 * p, 3 * q, 3 * r, 3 * s, 3 * o)) n++;
    }
  }
  return n;
}
/** Whether the way from p to q goes through the triangle a, b, c (Möller and Trumbore). */
export function pierces(x: ArrayLike<number>, p: number, q: number, a: number, b: number, c: number): boolean {
  const d = [x[q]! - x[p]!, x[q + 1]! - x[p + 1]!, x[q + 2]! - x[p + 2]!] as const;
  const e = [x[b]! - x[a]!, x[b + 1]! - x[a + 1]!, x[b + 2]! - x[a + 2]!] as const;
  const f = [x[c]! - x[a]!, x[c + 1]! - x[a + 1]!, x[c + 2]! - x[a + 2]!] as const;
  const h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]] as const;
  const det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
  if (Math.abs(det) < 1e-14) return false;
  const s = [x[p]! - x[a]!, x[p + 1]! - x[a + 1]!, x[p + 2]! - x[a + 2]!] as const;
  const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
  if (u < 0 || u > 1) return false;
  const g = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]] as const;
  const v = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / det;
  if (v < 0 || u + v > 1) return false;
  const t = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / det;
  return t > 0 && t < 1;
}
