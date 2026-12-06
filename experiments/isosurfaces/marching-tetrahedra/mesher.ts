// Marching tetrahedra: every grid cell is cut into six tetrahedra, and the
// surface is found in each one separately.
//
// A tetrahedron's four corners are each inside (field < 0) or outside.
// With one corner on its own (1 in, 3 out, or 3 in, 1 out) the surface cuts
// the three edges from that corner: one triangle. With two and two it cuts
// four edges: a quad, two triangles. On each cut edge the crossing is placed
// by linear interpolation of the two corners' values.
//
// Marching cubes (Lorensen and Cline, 1987) does the same per cube with a
// 256-case table, and some of its cases are ambiguous (two surfaces could
// pass through a face in two ways) and leave holes unless handled with
// care. A tetrahedron has no ambiguous cases, and the six used here (all
// sharing the cube's diagonal from corner 0 to corner 7: the Kuhn
// subdivision) cut every cube face along the same diagonal as the
// neighbouring cube does, so the mesh closes up without special cases. The
// price: more and thinner triangles.

import type { Field } from "../shared/field.ts";
import type { Grid } from "../shared/grid.ts";
import { List, pushQuad, type Mesh } from "../shared/mesh.ts";

/** Cube corners: corner c is at offset (c & 1, c >> 1 & 1, c >> 2 & 1). The six
 * tetrahedra each follow a path 0 → … → 7 along the cube's edges. */
const TETRAHEDRA = [
  [0, 1, 3, 7],
  [0, 1, 5, 7],
  [0, 2, 3, 7],
  [0, 2, 6, 7],
  [0, 4, 5, 7],
  [0, 4, 6, 7],
] as const;

export function mesh(grid: Grid, _field: Field): Mesh {
  const { n, side, values } = grid;
  const positions = new List((k) => new Float32Array(k));
  const triangles = new List((k) => new Uint32Array(k));
  const samples = side * side * side;
  // One vertex per cut grid edge, shared by every tetrahedron around it.
  const vertexOf = new Map<number, number>();
  const corner = new Int32Array(8);
  const value = new Float64Array(8);

  const point = (idx: number): [number, number, number] => {
    const i = idx % side;
    const j = Math.floor(idx / side) % side;
    const k = Math.floor(idx / (side * side));
    return grid.position(i, j, k);
  };

  /** The vertex where the surface crosses the edge between lattice points a and b. */
  const crossing = (a: number, b: number): number => {
    const key = a < b ? a * samples + b : b * samples + a;
    const known = vertexOf.get(key);
    if (known !== undefined) return known;
    const va = values[a]!;
    const vb = values[b]!;
    const t = va / (va - vb);
    const pa = point(a);
    const pb = point(b);
    const index = positions.length / 3;
    positions.push(pa[0] + t * (pb[0] - pa[0]), pa[1] + t * (pb[1] - pa[1]), pa[2] + t * (pb[2] - pa[2]));
    vertexOf.set(key, index);
    return index;
  };

  const p = (): Float32Array => positions.data;
  /**
   * Orders a polygon of cut edges (lattice-point pairs) to face from the
   * inside corners towards the outside ones, then returns its vertices.
   * The order is decided on the edges' midpoints, not the crossings: the
   * midpoint polygon has the same shape of loop but never collapses, while
   * a crossing next to a corner can make the real one a sliver too thin to
   * say which way it faces.
   */
  const facing = (cut: [number, number][], inside: number[], outside: number[]): number[] => {
    const mid = cut.map(([a, b]) => {
      const pa = point(a);
      const pb = point(b);
      return [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2] as const;
    });
    // Newell's normal of the midpoint polygon.
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < mid.length; i++) {
      const a = mid[i]!;
      const b = mid[(i + 1) % mid.length]!;
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    // From the inside corners' centre to the outside corners'.
    const centre = (list: number[]): [number, number, number] => {
      const c: [number, number, number] = [0, 0, 0];
      for (const idx of list) {
        const pt = point(idx);
        c[0] += pt[0] / list.length;
        c[1] += pt[1] / list.length;
        c[2] += pt[2] / list.length;
      }
      return c;
    };
    const ci = centre(inside);
    const co = centre(outside);
    const out = nx * (co[0] - ci[0]) + ny * (co[1] - ci[1]) + nz * (co[2] - ci[2]);
    const ordered = out >= 0 ? cut : cut.slice().reverse();
    return ordered.map(([a, b]) => crossing(a, b));
  };

  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          const idx = grid.index(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1));
          corner[c] = idx;
          value[c] = values[idx]!;
          if (value[c]! < 0) inside++;
        }
        // The whole cube on one side: nothing to do.
        if (inside === 0 || inside === 8) continue;
        for (const tet of TETRAHEDRA) {
          const ins: number[] = [];
          const outs: number[] = [];
          for (const c of tet) (value[c]! < 0 ? ins : outs).push(corner[c]!);
          if (ins.length === 0 || ins.length === 4) continue;
          if (ins.length === 1 || ins.length === 3) {
            // One corner alone: the triangle across its three edges.
            const [alone, others] = ins.length === 1 ? [ins[0]!, outs] : [outs[0]!, ins];
            const tri = facing(others.map((o): [number, number] => [alone, o]), ins, outs);
            triangles.push(tri[0]!, tri[1]!, tri[2]!);
          } else {
            // Two and two: the quad across the four edges between them, in
            // order around it (each consecutive pair shares a corner).
            const [a, b] = ins as [number, number];
            const [c, d] = outs as [number, number];
            const quad = facing([[a, c], [a, d], [b, d], [b, c]], ins, outs);
            pushQuad(triangles, p(), quad[0]!, quad[1]!, quad[2]!, quad[3]!);
          }
        }
      }
    }
  }
  return { positions: positions.done(), triangles: triangles.done() };
}
