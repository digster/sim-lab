// Triangles gathered on the CPU each frame, in arrays that grow as needed,
// and a piece's prism turned into them.

import type { Piece } from "./pieces.ts";
import type { Rgb } from "./kit.ts";

export class Soup {
  positions = new Float32Array(9 * 4096);
  normals = new Float32Array(9 * 4096);
  colours = new Float32Array(9 * 4096);
  /** Vertices so far. */
  count = 0;

  clear(): void {
    this.count = 0;
  }

  private grow(): void {
    for (const k of ["positions", "normals", "colours"] as const) {
      const bigger = new Float32Array(this[k].length * 2);
      bigger.set(this[k]);
      this[k] = bigger;
    }
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: ArrayLike<number>): void {
    if ((this.count + 1) * 3 > this.positions.length) this.grow();
    const k = this.count++ * 3;
    this.positions[k] = x;
    this.positions[k + 1] = y;
    this.positions[k + 2] = z;
    this.normals[k] = nx;
    this.normals[k + 1] = ny;
    this.normals[k + 2] = nz;
    this.colours[k] = c[0]!;
    this.colours[k + 1] = c[1]!;
    this.colours[k + 2] = c[2]!;
  }
}

/** Blue-grey through yellow to red: how near a part is to cracking (0..1). */
export function strainColour(s: number): Rgb {
  const t = Math.max(0, Math.min(1, s));
  return t < 0.5 ? [0.2 + 1.5 * t, 0.3 + 1.1 * t, 0.45 - 0.5 * t] : [0.95, 0.85 - 1.2 * (t - 0.5), 0.2];
}

/** A piece's prism: its two faces, and the sides that are open (cracked, or the panel's rim). */
export function prism(out: Soup, p: Piece, open: (edge: number) => boolean, face: ArrayLike<number>, side: ArrayLike<number>): void {
  const { R, x, half } = p;
  const pts = p.corners;
  const X = (a: number, b: number, c: number): [number, number, number] => [
    x[0]! + R[0]! * a + R[1]! * b + R[2]! * c,
    x[1]! + R[3]! * a + R[4]! * b + R[5]! * c,
    x[2]! + R[6]! * a + R[7]! * b + R[8]! * c,
  ];
  const front = pts.map(([a, b]) => X(a, b, half));
  const back = pts.map(([a, b]) => X(a, b, -half));
  const n: [number, number, number] = [R[2]!, R[5]!, R[8]!];
  for (let k = 1; k + 1 < pts.length; k++) {
    for (const v of [front[0]!, front[k]!, front[k + 1]!]) out.vertex(...v, ...n, face);
    for (const v of [back[0]!, back[k + 1]!, back[k]!]) out.vertex(...v, -n[0], -n[1], -n[2], face);
  }
  for (let k = 0; k < pts.length; k++) {
    if (!open(k)) continue;
    const m = (k + 1) % pts.length;
    const e = p.cell.edges[k]!.normal;
    const s: [number, number, number] = [R[0]! * e[0] + R[1]! * e[1], R[3]! * e[0] + R[4]! * e[1], R[6]! * e[0] + R[7]! * e[1]];
    for (const v of [back[k]!, back[m]!, front[m]!, back[k]!, front[m]!, front[k]!]) out.vertex(...v, ...s, side);
  }
}
