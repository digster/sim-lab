// Dual contouring (Ju, Losasso, Schaefer and Warren, 2002): each cell's
// vertex is the point that best fits the surface's tangent planes at the
// crossings. Everything else is the shared dual scaffold (../shared/dual.ts).
//
// At each crossing pᵢ the field's gradient gives the surface's normal nᵢ,
// and so a plane the surface touches there. A point x lies on all the
// planes when nᵢ · (x − pᵢ) = 0 for every i; with more planes than
// unknowns, take the least-squares best: minimise the quadratic error
//
//     E(x) = Σᵢ (nᵢ · (x − pᵢ))²
//
// (the QEF). Where two planes meet at an angle (a sharp edge) the best
// point lies on their line of intersection; where three meet, at the
// corner. That is how dual contouring reproduces sharp features from
// samples that never land on them.
//
// On a flat or gently curved piece, all the normals are nearly the same,
// and E is nearly flat along the surface: any point on the plane fits, and
// solving naively gives a point anywhere, even far outside the cell. So
// the solution is found relative to the crossings' average c (the "mass
// point"), and directions in which the planes say little are left alone:
// in the eigenvectors of AᵀA (A's rows the normals), only eigenvalues above
// cutoff² × the largest are inverted (a truncated pseudo-inverse, Lindstrom
// 2000). Then, optionally, the point is kept inside its cell.

import { gradient, type Field } from "../shared/field.ts";
import type { Grid } from "../shared/grid.ts";
import { dual } from "../shared/dual.ts";
import type { Mesh } from "../shared/mesh.ts";

/** Eigenvalues and eigenvectors (columns of v, row-major) of a symmetric
 * 3×3 matrix `m` (row-major), by Jacobi rotations. */
export function eigenSymmetric(m: number[]): { values: [number, number, number]; vectors: number[] } {
  const a = m.slice();
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 12; sweep++) {
    const off = a[1]! * a[1]! + a[2]! * a[2]! + a[5]! * a[5]!;
    if (off < 1e-24) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
      const apq = a[p * 3 + q]!;
      if (Math.abs(apq) < 1e-30) continue;
      const app = a[p * 3 + p]!;
      const aqq = a[q * 3 + q]!;
      // The rotation that zeroes a[p][q].
      const theta = (aqq - app) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        // Columns p and q of a, then rows p and q.
        const akp = a[k * 3 + p]!;
        const akq = a[k * 3 + q]!;
        a[k * 3 + p] = c * akp - s * akq;
        a[k * 3 + q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p * 3 + k]!;
        const aqk = a[q * 3 + k]!;
        a[p * 3 + k] = c * apk - s * aqk;
        a[q * 3 + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k * 3 + p]!;
        const vkq = v[k * 3 + q]!;
        v[k * 3 + p] = c * vkp - s * vkq;
        v[k * 3 + q] = s * vkp + c * vkq;
      }
    }
  }
  return { values: [a[0]!, a[4]!, a[8]!], vectors: v };
}

/**
 * The point minimising Σ (nᵢ · (x − pᵢ))², near the mass point, with
 * directions whose eigenvalue is under cutoff² × the largest left at the
 * mass point.
 */
export function solveQef(points: Float64Array, normals: Float64Array, count: number, cutoff: number): [number, number, number] {
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < count; i++) {
    cx += points[i * 3]! / count;
    cy += points[i * 3 + 1]! / count;
    cz += points[i * 3 + 2]! / count;
  }
  // AᵀA and Aᵀr, with r the planes' offsets from the mass point.
  const ata = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const atr = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const nx = normals[i * 3]!, ny = normals[i * 3 + 1]!, nz = normals[i * 3 + 2]!;
    const r = nx * (points[i * 3]! - cx) + ny * (points[i * 3 + 1]! - cy) + nz * (points[i * 3 + 2]! - cz);
    const n = [nx, ny, nz];
    for (let row = 0; row < 3; row++) {
      atr[row] = atr[row]! + n[row]! * r;
      for (let col = 0; col < 3; col++) ata[row * 3 + col] = ata[row * 3 + col]! + n[row]! * n[col]!;
    }
  }
  const { values, vectors } = eigenSymmetric(ata);
  const largest = Math.max(...values);
  const out: [number, number, number] = [cx, cy, cz];
  for (let e = 0; e < 3; e++) {
    if (values[e]! <= cutoff * cutoff * largest || values[e]! <= 1e-12) continue;
    const ve = [vectors[e]!, vectors[3 + e]!, vectors[6 + e]!];
    const along = (ve[0]! * atr[0]! + ve[1]! * atr[1]! + ve[2]! * atr[2]!) / values[e]!;
    out[0] += along * ve[0]!;
    out[1] += along * ve[1]!;
    out[2] += along * ve[2]!;
  }
  return out;
}

export function mesh(grid: Grid, field: Field, params: Record<string, number | boolean | string> = {}): Mesh {
  const cutoff = Number(params.cutoff ?? 0.1);
  const clamp = params.clamp ?? true;
  const normals = new Float64Array(12 * 3);
  return dual(grid, (points, count, corner, h) => {
    // The surface's normal at each crossing: the field's gradient there.
    for (let i = 0; i < count; i++) {
      const [gx, gy, gz] = gradient(field, points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!);
      const l = Math.hypot(gx, gy, gz) || 1;
      normals[i * 3] = gx / l;
      normals[i * 3 + 1] = gy / l;
      normals[i * 3 + 2] = gz / l;
    }
    const x = solveQef(points, normals, count, cutoff);
    if (clamp) {
      for (let k = 0; k < 3; k++) x[k] = Math.min(Math.max(x[k]!, corner[k]!), corner[k]! + h);
    }
    return x;
  });
}
