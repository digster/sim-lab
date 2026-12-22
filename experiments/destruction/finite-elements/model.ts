// Finite elements: the panel as a mesh of tetrahedra, each stretching as an
// elastic solid, and cracks opened where the material itself is overstressed
// (after O'Brien and Hodgins, 1999).
//
// Each element's deformation is F = D_s D_m⁻¹ (its edges now, times the
// inverse of its edges at rest). The Green strain E = ½(FᵀF − I) ignores
// rotation, so a tumbling shard feels no false stress; Hooke's law gives the
// stress S = λ tr(E) I + 2μE (+ a stiffer direction along wood's grain), and
// the corners are pulled by −V F S D_m⁻ᵀ.
//
// At every node the Cauchy stress of the elements round it is averaged. If
// its largest pull passes the strength, the node splits in two along the
// plane across that pull: elements on one side keep the node, those on the
// other get a copy. Cracks therefore follow element edges, but where and
// when they run comes from the stress alone.

import { num, type Params, random } from "../shared/kit.ts";
import { BAR, BARS_X, BARS_Y, HEIGHT, MIDDLE, setup, type Setup, WIDTH } from "../shared/materials.ts";
import type { Model } from "../shared/model.ts";
import { type Soup, strainColour } from "../shared/paint.ts";
import { Ball } from "../shared/pieces.ts";

/** Corners of each face of a tetrahedron, opposite corners 0 to 3, facing outwards. */
const FACES = [[1, 3, 2], [0, 2, 3], [0, 3, 1], [0, 1, 2]] as const;

interface Bar {
  a: number;
  b: number;
  drawn: number;
  snapped: boolean;
}

export class Elements implements Model {
  readonly ball: Ball;
  readonly dt: number;
  /** Nodes: positions, velocities, forces (x y z), mass, and whether the frame holds them. */
  nodes = 0;
  readonly x: Float64Array;
  readonly v: Float64Array;
  readonly f: Float64Array;
  readonly m: Float64Array;
  readonly fixed: Uint8Array;
  /** Which bar line a node lies on (1), if any. */
  readonly onBar: Uint8Array;
  /** Elements: four nodes each, inverse rest edges (9), volume, and 1 while whole (0 once crushed). */
  readonly tets: Int32Array;
  readonly inv: Float64Array;
  readonly vol: Float64Array;
  readonly live: Uint8Array;
  readonly count: number;
  /** The element across each face at rest (−1 outside), and the face's area. */
  readonly across: Int32Array;
  readonly faceArea: Float64Array;
  readonly strain: Float32Array;
  readonly bars: Bar[] = [];
  private around: number[][] = [];
  private stress: Float64Array;
  private weight: Float64Array;
  private rested: Uint16Array;
  private s: Setup;
  private lambda: number;
  private mu: number;
  private fibre: number;
  private along: number;
  private split: number;
  private crushed = 0;
  private splits = 0;
  private scale: number;

  constructor(params: Params) {
    this.s = setup(params);
    const m = this.s.material;
    const nx = Math.round(num(params, "across", 24));
    const ny = Math.round((nx * HEIGHT) / WIDTH);
    const T = m.thickness;
    const rand = random(11);
    this.count = nx * ny * 5;
    const room = this.count * 4;
    this.x = new Float64Array(room * 3);
    this.v = new Float64Array(room * 3);
    this.f = new Float64Array(room * 3);
    this.m = new Float64Array(room);
    this.fixed = new Uint8Array(room);
    this.onBar = new Uint8Array(room);
    this.rested = new Uint16Array(room);
    this.stress = new Float64Array(room * 6);
    this.weight = new Float64Array(room);
    this.tets = new Int32Array(this.count * 4);
    this.inv = new Float64Array(this.count * 9);
    this.vol = new Float64Array(this.count);
    this.live = new Uint8Array(this.count).fill(1);
    this.across = new Int32Array(this.count * 4).fill(-1);
    this.faceArea = new Float64Array(this.count * 4);
    this.strain = new Float32Array(this.count);
    this.ball = new Ball(this.s);

    const foot = String(params.held).startsWith("Foot");
    const dx = WIDTH / nx;
    const dy = HEIGHT / ny;
    const near = (v: number, list: number[], step: number): boolean => m.bars && list.some((b) => Math.abs(b - v) < step / 2);
    const id = (i: number, j: number, k: number): number => (j * (nx + 1) + i) * 2 + k;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        // Shift inner nodes about, so that cracks have no grid to follow.
        const inner = i > 0 && j > 0 && i < nx && j < ny;
        const x = (i / nx - 0.5) * WIDTH + (inner ? (rand() - 0.5) * 0.5 * dx : 0);
        const y = (j / ny - 0.5) * HEIGHT + (inner ? (rand() - 0.5) * 0.5 * dy : 0);
        for (let k = 0; k < 2; k++) {
          const n = id(i, j, k);
          this.x.set([x, y + MIDDLE, (k - 0.5) * T], n * 3);
          this.fixed[n] = (foot ? j === 0 : !inner) ? 1 : 0;
          this.onBar[n] = near((i / nx - 0.5) * WIDTH, BARS_X, dx) || near((j / ny - 0.5) * HEIGHT, BARS_Y, dy) ? 1 : 0;
        }
      }
    }
    this.nodes = (nx + 1) * (ny + 1) * 2;
    // Five tetrahedra to a brick, mirrored in every other one so that faces meet.
    const EVEN = [[0, 1, 3, 4], [1, 2, 3, 6], [1, 4, 6, 5], [3, 4, 7, 6], [1, 3, 4, 6]];
    const ODD = [[0, 1, 2, 5], [0, 2, 3, 7], [0, 5, 7, 4], [2, 5, 6, 7], [0, 2, 7, 5]];
    let e = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c = [id(i, j, 0), id(i + 1, j, 0), id(i + 1, j + 1, 0), id(i, j + 1, 0), id(i, j, 1), id(i + 1, j, 1), id(i + 1, j + 1, 1), id(i, j + 1, 1)];
        for (const t of (i + j) % 2 === 0 ? EVEN : ODD) {
          const n = t.map((q) => c[q]!);
          if (this.volume(n) < 0) [n[2], n[3]] = [n[3]!, n[2]!];
          this.tets.set(n, e * 4);
          e++;
        }
      }
    }
    this.around = Array.from({ length: room }, () => []);
    const faces = new Map<string, number>();
    let shortest = Infinity;
    for (let t = 0; t < this.count; t++) {
      const n = [0, 1, 2, 3].map((q) => this.tets[t * 4 + q]!);
      const V = this.volume(n);
      this.vol[t] = V;
      this.inv.set(this.invert(n), t * 9);
      for (const q of n) {
        this.m[q] = this.m[q]! + (V * m.density) / 4;
        this.around[q]!.push(t);
      }
      FACES.forEach((f, q) => {
        const g = f.map((c) => n[c]!);
        const key = [...g].sort((a, b) => a - b).join();
        const at = t * 4 + q;
        const [a, b, c] = g.map((h) => [this.x[h * 3]!, this.x[h * 3 + 1]!, this.x[h * 3 + 2]!]) as [number[], number[], number[]];
        const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
        const w = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
        const area = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
        this.faceArea[at] = area;
        shortest = Math.min(shortest, (3 * V) / area);
        const other = faces.get(key);
        if (other === undefined) faces.set(key, at);
        else {
          this.across[at] = other >> 2;
          this.across[other] = t;
        }
      });
    }
    const E = m.density * m.wave ** 2;
    const base = m.grain > 1 ? 0.3 * E : E;
    const nu = 0.2;
    this.lambda = (base * nu) / ((1 + nu) * (1 - 2 * nu));
    this.mu = base / (2 * (1 + nu));
    this.fibre = m.grain > 1 ? 0.7 * E : 0;
    this.scale = num(params, "strength", 1);
    // The strength along the grain (x) and across it; the same number where there is no grain.
    this.along = E * m.strain * this.scale;
    this.split = base * m.across * this.scale;
    // The step a sound wave needs to cross the thinnest element, with a margin.
    this.dt = (0.45 * shortest) / (m.wave * 1.1);
  }

  private volume(n: number[]): number {
    const d = this.edges(n);
    return (d[0]! * (d[4]! * d[8]! - d[5]! * d[7]!) - d[1]! * (d[3]! * d[8]! - d[5]! * d[6]!) + d[2]! * (d[3]! * d[7]! - d[4]! * d[6]!)) / 6;
  }
  /** The edges from corner 0 as the columns of a matrix (by rows). */
  private edges(n: number[]): number[] {
    const x = this.x;
    const d: number[] = [];
    for (let r = 0; r < 3; r++) for (let c = 1; c < 4; c++) d.push(x[n[c]! * 3 + r]! - x[n[0]! * 3 + r]!);
    return d;
  }
  private invert(n: number[]): number[] {
    const [a, b, c, d, e, f, g, h, i] = this.edges(n) as [number, number, number, number, number, number, number, number, number];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / det);
  }

  /** Every element's pull on its corners, and the stress averaged at the nodes. */
  forces(): void {
    const { x, v, f, tets, inv, vol, live, lambda, mu, fibre, stress, weight } = this;
    f.fill(0, 0, this.nodes * 3);
    stress.fill(0, 0, this.nodes * 6);
    weight.fill(0, 0, this.nodes);
    const damp = 2.5e-5;
    for (let t = 0; t < this.count; t++) {
      if (!live[t]) continue;
      const n0 = tets[t * 4]! * 3;
      const n1 = tets[t * 4 + 1]! * 3;
      const n2 = tets[t * 4 + 2]! * 3;
      const n3 = tets[t * 4 + 3]! * 3;
      const k = t * 9;
      const i0 = inv[k]!, i1 = inv[k + 1]!, i2 = inv[k + 2]!, i3 = inv[k + 3]!, i4 = inv[k + 4]!, i5 = inv[k + 5]!, i6 = inv[k + 6]!, i7 = inv[k + 7]!, i8 = inv[k + 8]!;
      // F, row by row, from positions; and its rate from velocities.
      let a = x[n1]! - x[n0]!, b = x[n2]! - x[n0]!, c = x[n3]! - x[n0]!;
      const F0 = a * i0 + b * i3 + c * i6, F1 = a * i1 + b * i4 + c * i7, F2 = a * i2 + b * i5 + c * i8;
      a = x[n1 + 1]! - x[n0 + 1]!; b = x[n2 + 1]! - x[n0 + 1]!; c = x[n3 + 1]! - x[n0 + 1]!;
      const F3 = a * i0 + b * i3 + c * i6, F4 = a * i1 + b * i4 + c * i7, F5 = a * i2 + b * i5 + c * i8;
      a = x[n1 + 2]! - x[n0 + 2]!; b = x[n2 + 2]! - x[n0 + 2]!; c = x[n3 + 2]! - x[n0 + 2]!;
      const F6 = a * i0 + b * i3 + c * i6, F7 = a * i1 + b * i4 + c * i7, F8 = a * i2 + b * i5 + c * i8;
      a = v[n1]! - v[n0]!; b = v[n2]! - v[n0]!; c = v[n3]! - v[n0]!;
      const G0 = a * i0 + b * i3 + c * i6, G1 = a * i1 + b * i4 + c * i7, G2 = a * i2 + b * i5 + c * i8;
      a = v[n1 + 1]! - v[n0 + 1]!; b = v[n2 + 1]! - v[n0 + 1]!; c = v[n3 + 1]! - v[n0 + 1]!;
      const G3 = a * i0 + b * i3 + c * i6, G4 = a * i1 + b * i4 + c * i7, G5 = a * i2 + b * i5 + c * i8;
      a = v[n1 + 2]! - v[n0 + 2]!; b = v[n2 + 2]! - v[n0 + 2]!; c = v[n3 + 2]! - v[n0 + 2]!;
      const G6 = a * i0 + b * i3 + c * i6, G7 = a * i1 + b * i4 + c * i7, G8 = a * i2 + b * i5 + c * i8;
      const J = F0 * (F4 * F8 - F5 * F7) - F1 * (F3 * F8 - F5 * F6) + F2 * (F3 * F7 - F4 * F6);
      if (J < 0.25 || J > 4) {
        // Squeezed flat or torn past sense: crushed to dust (codes for this call it erosion).
        live[t] = 0;
        this.crushed++;
        continue;
      }
      // Green strain, plus a little of its rate for damping.
      const exx = 0.5 * (F0 * F0 + F3 * F3 + F6 * F6 - 1) + damp * (F0 * G0 + F3 * G3 + F6 * G6);
      const eyy = 0.5 * (F1 * F1 + F4 * F4 + F7 * F7 - 1) + damp * (F1 * G1 + F4 * G4 + F7 * G7);
      const ezz = 0.5 * (F2 * F2 + F5 * F5 + F8 * F8 - 1) + damp * (F2 * G2 + F5 * G5 + F8 * G8);
      const exy = 0.5 * (F0 * F1 + F3 * F4 + F6 * F7) + 0.5 * damp * (F0 * G1 + F3 * G4 + F6 * G7 + G0 * F1 + G3 * F4 + G6 * F7);
      const exz = 0.5 * (F0 * F2 + F3 * F5 + F6 * F8) + 0.5 * damp * (F0 * G2 + F3 * G5 + F6 * G8 + G0 * F2 + G3 * F5 + G6 * F8);
      const eyz = 0.5 * (F1 * F2 + F4 * F5 + F7 * F8) + 0.5 * damp * (F1 * G2 + F4 * G5 + F7 * G8 + G1 * F2 + G4 * F5 + G7 * F8);
      const p = lambda * (exx + eyy + ezz);
      const sxx = p + 2 * mu * exx + fibre * exx, syy = p + 2 * mu * eyy, szz = p + 2 * mu * ezz;
      const sxy = 2 * mu * exy, sxz = 2 * mu * exz, syz = 2 * mu * eyz;
      // P = F S, then the corner forces −V P D_m⁻ᵀ.
      const P0 = F0 * sxx + F1 * sxy + F2 * sxz, P1 = F0 * sxy + F1 * syy + F2 * syz, P2 = F0 * sxz + F1 * syz + F2 * szz;
      const P3 = F3 * sxx + F4 * sxy + F5 * sxz, P4 = F3 * sxy + F4 * syy + F5 * syz, P5 = F3 * sxz + F4 * syz + F5 * szz;
      const P6 = F6 * sxx + F7 * sxy + F8 * sxz, P7 = F6 * sxy + F7 * syy + F8 * syz, P8 = F6 * sxz + F7 * syz + F8 * szz;
      const V = -vol[t]!;
      const h1x = V * (P0 * i0 + P1 * i1 + P2 * i2), h1y = V * (P3 * i0 + P4 * i1 + P5 * i2), h1z = V * (P6 * i0 + P7 * i1 + P8 * i2);
      const h2x = V * (P0 * i3 + P1 * i4 + P2 * i5), h2y = V * (P3 * i3 + P4 * i4 + P5 * i5), h2z = V * (P6 * i3 + P7 * i4 + P8 * i5);
      const h3x = V * (P0 * i6 + P1 * i7 + P2 * i8), h3y = V * (P3 * i6 + P4 * i7 + P5 * i8), h3z = V * (P6 * i6 + P7 * i7 + P8 * i8);
      f[n1] = f[n1]! + h1x; f[n1 + 1] = f[n1 + 1]! + h1y; f[n1 + 2] = f[n1 + 2]! + h1z;
      f[n2] = f[n2]! + h2x; f[n2 + 1] = f[n2 + 1]! + h2y; f[n2 + 2] = f[n2 + 2]! + h2z;
      f[n3] = f[n3]! + h3x; f[n3 + 1] = f[n3 + 1]! + h3y; f[n3 + 2] = f[n3 + 2]! + h3z;
      f[n0] = f[n0]! - h1x - h2x - h3x; f[n0 + 1] = f[n0 + 1]! - h1y - h2y - h3y; f[n0 + 2] = f[n0 + 2]! - h1z - h2z - h3z;
      // Cauchy stress P Fᵀ / J, shared out to the corners by volume.
      const w = vol[t]!;
      const g = w / J;
      const cxx = g * (P0 * F0 + P1 * F1 + P2 * F2), cyy = g * (P3 * F3 + P4 * F4 + P5 * F5), czz = g * (P6 * F6 + P7 * F7 + P8 * F8);
      const cxy = g * (P0 * F3 + P1 * F4 + P2 * F5), cxz = g * (P0 * F6 + P1 * F7 + P2 * F8), cyz = g * (P3 * F6 + P4 * F7 + P5 * F8);
      const size = Math.max(cxx / this.along, cyy / this.split, czz / this.split, 0) / w;
      this.strain[t] = Math.max(size, this.strain[t]! * 0.97);
      for (let i = 0; i < 4; i++) {
        const n = tets[t * 4 + i]!;
        const q = n * 6;
        weight[n] = weight[n]! + w;
        stress[q] = stress[q]! + cxx;
        stress[q + 1] = stress[q + 1]! + cyy;
        stress[q + 2] = stress[q + 2]! + czz;
        stress[q + 3] = stress[q + 3]! + cxy;
        stress[q + 4] = stress[q + 4]! + cxz;
        stress[q + 5] = stress[q + 5]! + cyz;
      }
    }
  }

  /** Splits every node whose average pull is past the strength. */
  private crack(): void {
    const { stress, weight, rested } = this;
    const end = this.nodes;
    const grain = this.fibre > 0;
    const low = Math.min(this.split, this.along);
    for (let n = 0; n < end; n++) {
      if (rested[n]! > 0) {
        rested[n] = rested[n]! - 1;
        continue;
      }
      const w = weight[n]!;
      if (w === 0 || this.around[n]!.length < 2) continue;
      const k = n * 6;
      // No pull can exceed the largest diagonal plus the shears: most nodes stop here.
      if (Math.max(stress[k]!, stress[k + 1]!, stress[k + 2]!) + Math.abs(stress[k + 3]!) + Math.abs(stress[k + 4]!) + Math.abs(stress[k + 5]!) < low * w) continue;
      const s = [stress[k]! / w, stress[k + 1]! / w, stress[k + 2]! / w, stress[k + 3]! / w, stress[k + 4]! / w, stress[k + 5]! / w];
      const pull = largest(s);
      let normal = pull.n;
      let over = pull.value / (grain ? this.split + (this.along - this.split) * normal[0]! ** 2 : this.split);
      if (grain && s[1]! / this.split > over) {
        // Wood splits along its grain before it breaks across it.
        over = s[1]! / this.split;
        normal = [0, 1, 0];
      }
      if (over > 1) this.splitNode(n, normal);
    }
  }

  private splitNode(n: number, normal: number[]): void {
    const { x, tets, fixed } = this;
    const mine = this.around[n]!.filter((t) => this.live[t]);
    const far: number[] = [];
    const keep: number[] = [];
    for (const t of mine) {
      let d = 0;
      for (let q = 0; q < 4; q++) for (let i = 0; i < 3; i++) d += (x[tets[t * 4 + q]! * 3 + i]! - x[n * 3 + i]!) * normal[i]!;
      (d > 0 ? far : keep).push(t);
    }
    if (!far.length || !keep.length) {
      if (!fixed[n]) {
        this.rested[n] = 20;
        return;
      }
      // Torn off the frame: everything here lets go of it.
      far.length = 0;
      far.push(...mine);
      keep.length = 0;
    } else if (fixed[n]) {
      // At the frame, the side reaching further into the panel is the one that lets go.
      const deep = (list: number[]): number => list.reduce((a, t) => a + [0, 1, 2, 3].reduce((b, q) => b - Math.abs(x[tets[t * 4 + q]! * 3]!) / WIDTH - Math.abs(x[tets[t * 4 + q]! * 3 + 1]! - MIDDLE) / HEIGHT, 0), 0) / list.length;
      if (deep(keep) > deep(far)) {
        const swap = [...far];
        far.splice(0, far.length, ...keep);
        keep.splice(0, keep.length, ...swap);
      }
    }
    this.splits++;
    this.copy(n, far);
    // Opening these faces can leave other nodes joining elements that meet
    // only at that point, like a hinge: give each group its own node too.
    const touched = new Set<number>();
    for (const t of mine) for (let q = 0; q < 4; q++) touched.add(tets[t * 4 + q]!);
    for (const q of touched) this.unhinge(q);
  }

  /** Gives the elements `far` their own copy of node n. */
  private copy(n: number, far: number[]): void {
    const { x, v, m, tets, fixed } = this;
    if (this.nodes >= this.m.length) return;
    const c = this.nodes++;
    for (let i = 0; i < 3; i++) {
      x[c * 3 + i] = x[n * 3 + i]!;
      v[c * 3 + i] = v[n * 3 + i]!;
    }
    fixed[c] = 0;
    let moved = 0;
    for (const t of far) {
      moved += (this.vol[t]! * this.s.material.density) / 4;
      for (let q = 0; q < 4; q++) if (tets[t * 4 + q] === n) tets[t * 4 + q] = c;
    }
    m[c] = moved;
    m[n] = Math.max(m[n]! - moved, 1e-9);
    this.around[c] = far;
    this.around[n] = this.around[n]!.filter((t) => !far.includes(t));
    this.rested[c] = this.rested[n] = 12;
    if (this.onBar[n]) {
      this.onBar[c] = 1;
      this.bars.push({ a: n, b: c, drawn: 0, snapped: false });
    }
  }

  /** Splits a node whose elements no longer hang together through shared faces, one node to a group. */
  private unhinge(n: number): void {
    const left = new Set(this.around[n]!.filter((t) => this.live[t]));
    let first = true;
    while (left.size > 0) {
      const group: number[] = [];
      const queue = [left.values().next().value as number];
      left.delete(queue[0]!);
      while (queue.length) {
        const t = queue.pop()!;
        group.push(t);
        for (let q = 0; q < 4; q++) {
          const at = t * 4 + q;
          const other = this.across[at]!;
          if (this.tets[at] !== n && left.has(other) && this.joined(at)) {
            left.delete(other);
            queue.push(other);
          }
        }
      }
      if (!first) this.copy(n, group);
      first = false;
    }
  }

  step(): void {
    const { x, v, f, m, fixed, ball, dt } = this;
    this.forces();
    this.crack();
    // Steel across the cracks: two mats, one near each face, so each node's share is half a bar.
    for (const b of this.bars) {
      if (b.snapped) continue;
      const a3 = b.a * 3;
      const b3 = b.b * 3;
      const d = [x[b3]! - x[a3]!, x[b3 + 1]! - x[a3 + 1]!, x[b3 + 2]! - x[a3 + 2]!];
      const l = Math.hypot(d[0]!, d[1]!, d[2]!);
      if (l < 1e-9) continue;
      const k = BAR.stiffness / 2;
      let pull = k * Math.max(0, l - b.drawn);
      if (pull > BAR.yield / 2) {
        b.drawn += (pull - BAR.yield / 2) / k;
        pull = BAR.yield / 2;
        if (b.drawn > BAR.snap) b.snapped = true;
      }
      for (let i = 0; i < 3; i++) {
        const g = (pull * d[i]!) / l + 15 * (v[b3 + i]! - v[a3 + i]!);
        f[a3 + i] = f[a3 + i]! + g;
        f[b3 + i] = f[b3 + i]! - g;
      }
    }
    ball.v[1] = ball.v[1]! - 9.81 * dt;
    const r = ball.radius;
    for (let n = 0; n < this.nodes; n++) {
      if (m[n]! <= 1e-9) continue;
      const k = n * 3;
      if (fixed[n]) {
        v[k] = v[k + 1] = v[k + 2] = 0;
      } else {
        const w = dt / m[n]!;
        v[k] = v[k]! + f[k]! * w;
        v[k + 1] = v[k + 1]! + f[k + 1]! * w - 9.81 * dt;
        v[k + 2] = v[k + 2]! + f[k + 2]! * w;
      }
      // The ball: a node inside it is pushed out, and the two exchange momentum.
      const dx = x[k]! - ball.x[0]!;
      const dy = x[k + 1]! - ball.x[1]!;
      const dz = x[k + 2]! - ball.x[2]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r * r && d2 > 0) {
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d, nz = dz / d;
        const vn: number = (v[k]! - ball.v[0]!) * nx + (v[k + 1]! - ball.v[1]!) * ny + (v[k + 2]! - ball.v[2]!) * nz;
        const want = Math.min(0.3, (0.02 * (r - d)) / dt);
        if (vn < want) {
          const im = fixed[n] ? 0 : 1 / m[n]!;
          const j: number = (want - vn) / (im + ball.invMass);
          v[k] = v[k]! + j * im * nx;
          v[k + 1] = v[k + 1]! + j * im * ny;
          v[k + 2] = v[k + 2]! + j * im * nz;
          ball.v[0] = ball.v[0]! - j * ball.invMass * nx;
          ball.v[1] = ball.v[1]! - j * ball.invMass * ny;
          ball.v[2] = ball.v[2]! - j * ball.invMass * nz;
        }
      }
      if (fixed[n]) continue;
      if (x[k + 1]! <= 0.002 && v[k + 1]! < 0) {
        // The floor: stop, and lose most of the sliding.
        v[k + 1] = 0;
        v[k] = v[k]! * 0.96;
        v[k + 2] = v[k + 2]! * 0.96;
      }
      x[k] = x[k]! + v[k]! * dt;
      x[k + 1] = Math.max(0.002, x[k + 1]! + v[k + 1]! * dt);
      x[k + 2] = x[k + 2]! + v[k + 2]! * dt;
    }
    if (ball.x[1]! < r && ball.v[1]! < 0) ball.v[1] = -0.3 * ball.v[1]!;
    ball.move(dt);
  }

  /** Whether two elements that met at a face still share its three nodes. */
  private joined(at: number): boolean {
    const other = this.across[at]!;
    const t = at >> 2;
    if (other < 0 || !this.live[other]) return false;
    const T = this.tets;
    for (const c of FACES[at & 3]!) {
      const n = T[t * 4 + c]!;
      const o = other * 4;
      if (T[o] !== n && T[o + 1] !== n && T[o + 2] !== n && T[o + 3] !== n) return false;
    }
    return true;
  }

  paint(out: Soup, strain: boolean): void {
    const m = this.s.material;
    const { x, tets } = this;
    for (let t = 0; t < this.count; t++) {
      if (!this.live[t]) continue;
      const own = strain ? strainColour(this.strain[t]!) : null;
      for (let q = 0; q < 4; q++) {
        const at = t * 4 + q;
        if (this.joined(at)) continue;
        const g = FACES[q]!;
        const a = tets[t * 4 + g[0]]! * 3, b = tets[t * 4 + g[1]]! * 3, c = tets[t * 4 + g[2]]! * 3;
        const ux = x[b]! - x[a]!, uy = x[b + 1]! - x[a + 1]!, uz = x[b + 2]! - x[a + 2]!;
        const wx = x[c]! - x[a]!, wy = x[c + 1]! - x[a + 1]!, wz = x[c + 2]! - x[a + 2]!;
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const colour = own ?? (this.across[at]! < 0 ? m.colour : m.inside);
        for (const n of [a, b, c]) out.vertex(x[n]!, x[n + 1]!, x[n + 2]!, nx, ny, nz, colour);
      }
    }
  }

  loose(): number {
    const parent = Int32Array.from({ length: this.count + 1 }, (_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
      return i;
    };
    for (let t = 0; t < this.count; t++) {
      if (!this.live[t]) continue;
      for (let q = 0; q < 4; q++) {
        if (this.fixed[this.tets[t * 4 + q]!]) parent[find(t)] = find(this.count);
        if (this.across[t * 4 + q]! > t && this.joined(t * 4 + q)) parent[find(t)] = find(this.across[t * 4 + q]!);
      }
    }
    let groups = 0;
    for (let t = 0; t < this.count; t++) if (this.live[t] && find(t) === t && find(this.count) !== t) groups++;
    return groups;
  }

  cracked(): number {
    let area = 0;
    for (let at = 0; at < this.count * 4; at++) if (this.across[at]! > at >> 2 && !this.joined(at)) area += this.faceArea[at]!;
    return area;
  }

  notes(): [string, string][] {
    return [
      ["elements", `${this.count.toLocaleString("en-GB")}${this.crushed ? `, ${this.crushed} crushed` : ""}`],
      ["nodes split", String(this.splits)],
    ];
  }
}

/** The largest principal stress of a symmetric tensor (xx, yy, zz, xy, xz, yz) and its direction. */
export function largest(s: number[]): { value: number; n: number[] } {
  const [a, b, c, d, e, f] = s as [number, number, number, number, number, number];
  const q = (a + b + c) / 3;
  const p = Math.sqrt(((a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * (d * d + e * e + f * f)) / 6);
  if (p < 1e-12) return { value: q, n: [1, 0, 0] };
  const A = (a - q) / p, B = (b - q) / p, D = (c - q) / p, dd = d / p, ee = e / p, ff = f / p;
  const half = (A * (B * D - ff * ff) - dd * (dd * D - ff * ee) + ee * (dd * ff - B * ee)) / 2;
  const value = q + 2 * p * Math.cos(Math.acos(Math.max(-1, Math.min(1, half))) / 3);
  // The direction: any column of (S − λ₂)(S − λ₃) is along it; the longest cross product of two rows of S − λ₁ is simpler and as good.
  const r = [[a - value, d, e], [d, b - value, f], [e, f, c - value]];
  let n = [1, 0, 0];
  let best = 0;
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
    const u = r[i]!;
    const w = r[j]!;
    const k = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const l = Math.hypot(k[0]!, k[1]!, k[2]!);
    if (l > best) {
      best = l;
      n = k.map((v) => v / l);
    }
  }
  return { value, n };
}
