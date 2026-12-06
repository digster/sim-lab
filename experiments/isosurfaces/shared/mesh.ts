// What a mesher returns, and the measurements the sketches log and the tests
// check: whether the mesh is closed, its Euler characteristic, how far it
// strays from the true surface, and how many of its triangles are slivers.

import { gradient, type Field } from "./field.ts";
import type { Grid } from "./grid.ts";

export interface Mesh {
  /** xyz per vertex. */
  positions: Float32Array;
  /** Three vertex indices per triangle, anticlockwise seen from outside. */
  triangles: Uint32Array;
}

/** A mesher: the sampled grid (and the field, for anything it needs between
 * samples) to a mesh. */
export type Mesher = (grid: Grid, field: Field, params: Record<string, number | boolean | string>) => Mesh;

/** A growable list of numbers, for building meshes without knowing their size. */
export class List<T extends Float32Array | Uint32Array> {
  data: T;
  length = 0;
  private make: (n: number) => T;
  constructor(make: (n: number) => T) {
    this.make = make;
    this.data = make(1024);
  }
  push(...values: number[]): void {
    if (this.length + values.length > this.data.length) {
      const next = this.make(Math.max(this.data.length * 2, this.length + values.length));
      next.set(this.data);
      this.data = next;
    }
    for (const v of values) this.data[this.length++] = v;
  }
  done(): T {
    return this.data.slice(0, this.length) as T;
  }
}

/** Splits quad a-b-c-d (anticlockwise) into two triangles along its shorter
 * diagonal: fewer long thin triangles. */
export function pushQuad(out: List<Uint32Array>, p: Float32Array, a: number, b: number, c: number, d: number): void {
  const dist = (u: number, v: number): number =>
    (p[u * 3]! - p[v * 3]!) ** 2 + (p[u * 3 + 1]! - p[v * 3 + 1]!) ** 2 + (p[u * 3 + 2]! - p[v * 3 + 2]!) ** 2;
  if (dist(a, c) <= dist(b, d)) out.push(a, b, c, a, c, d);
  else out.push(b, c, d, b, d, a);
}

/** Edge bookkeeping: whether every edge has exactly two triangles, used in
 * opposite directions (a closed surface with a consistent outside). */
export function edges(mesh: Mesh): { edges: number; open: number; unpaired: number; nonManifold: number } {
  const directed = new Map<number, number>();
  const nv = mesh.positions.length / 3;
  const t = mesh.triangles;
  for (let i = 0; i < t.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const a = t[i + e]!;
      const b = t[i + ((e + 1) % 3)]!;
      const key = a * nv + b;
      directed.set(key, (directed.get(key) ?? 0) + 1);
    }
  }
  let count = 0;
  let open = 0;
  let unpaired = 0;
  let nonManifold = 0;
  for (const [key, n] of directed) {
    const a = Math.floor(key / nv);
    const b = key - a * nv;
    const back = directed.get(b * nv + a) ?? 0;
    if (a < b || back === 0) count++;
    if (back === 0) open++;
    else if (back !== n) unpaired++;
    if (n > 1) nonManifold++;
  }
  return { edges: count, open, unpaired, nonManifold };
}

/** Connected pieces (by shared vertices). */
export function components(mesh: Mesh): number {
  const nv = mesh.positions.length / 3;
  const parent = new Int32Array(nv).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const used = new Uint8Array(nv);
  const t = mesh.triangles;
  for (let i = 0; i < t.length; i += 3) {
    for (let e = 0; e < 3; e++) used[t[i + e]!] = 1;
    const a = find(t[i]!);
    parent[find(t[i + 1]!)] = a;
    parent[find(t[i + 2]!)] = a;
  }
  let roots = 0;
  for (let i = 0; i < nv; i++) if (used[i] && find(i) === i) roots++;
  return roots;
}

/** V − E + F over the vertices triangles use: 2 per closed piece, minus 2
 * for every hole through it (genus). */
export function euler(mesh: Mesh): number {
  const nv = mesh.positions.length / 3;
  const used = new Uint8Array(nv);
  for (const v of mesh.triangles) used[v] = 1;
  let v = 0;
  for (const u of used) v += u;
  return v - edges(mesh).edges + mesh.triangles.length / 3;
}

/** How far the mesh strays from the true surface: |field| at every
 * vertex and every triangle's centre, in cells (the field is nearly a
 * distance). The mean, the 99th percentile and the worst. */
export function deviation(mesh: Mesh, f: Field, h: number): { mean: number; p99: number; max: number } {
  const p = mesh.positions;
  const t = mesh.triangles;
  const d = new Float64Array(p.length / 3 + t.length / 3);
  let n = 0;
  for (let i = 0; i < p.length; i += 3) d[n++] = Math.abs(f(p[i]!, p[i + 1]!, p[i + 2]!)) / h;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, c = t[i + 2]! * 3;
    d[n++] = Math.abs(f((p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3)) / h;
  }
  if (n === 0) return { mean: 0, p99: 0, max: 0 };
  let sum = 0;
  for (const v of d) sum += v;
  d.sort();
  return { mean: sum / n, p99: d[Math.floor(0.99 * (n - 1))]!, max: d[n - 1]! };
}

/** The share of triangles with an angle under `degrees` (slivers), and of
 * triangles with no area at all. */
export function slivers(mesh: Mesh, degrees = 10): { thin: number; flat: number } {
  const p = mesh.positions;
  const t = mesh.triangles;
  const limit = Math.cos((degrees * Math.PI) / 180);
  let thin = 0;
  let flat = 0;
  const count = t.length / 3;
  for (let i = 0; i < t.length; i += 3) {
    const v = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3];
    let worst = -1;
    let degenerate = false;
    for (let k = 0; k < 3; k++) {
      const o = v[k]!, a = v[(k + 1) % 3]!, b = v[(k + 2) % 3]!;
      const ux = p[a]! - p[o]!, uy = p[a + 1]! - p[o + 1]!, uz = p[a + 2]! - p[o + 2]!;
      const wx = p[b]! - p[o]!, wy = p[b + 1]! - p[o + 1]!, wz = p[b + 2]! - p[o + 2]!;
      const lu = Math.hypot(ux, uy, uz);
      const lw = Math.hypot(wx, wy, wz);
      if (lu < 1e-12 || lw < 1e-12) {
        degenerate = true;
        break;
      }
      worst = Math.max(worst, (ux * wx + uy * wy + uz * wz) / (lu * lw));
    }
    if (degenerate || worst > 1 - 1e-9) flat++;
    else if (worst > limit) thin++;
  }
  return { thin: count ? (thin + flat) / count : 0, flat: count ? flat / count : 0 };
}

/** Smooth normals from the field's gradient at each vertex. */
export function fieldNormals(mesh: Mesh, f: Field): Float32Array {
  const p = mesh.positions;
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const [gx, gy, gz] = gradient(f, p[i]!, p[i + 1]!, p[i + 2]!, 1e-3);
    const l = Math.hypot(gx, gy, gz) || 1;
    out[i] = gx / l;
    out[i + 1] = gy / l;
    out[i + 2] = gz / l;
  }
  return out;
}
