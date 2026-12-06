// What surface nets and dual contouring share: they are "dual" methods.
// Marching methods put vertices on the grid's edges; dual methods put one
// vertex inside every cell the surface passes through, and join the cells
// instead:
//
// 1. Every cell whose eight corners are not all on one side gets one
//    vertex. Where in the cell is the algorithm's choice (`place`), from
//    the points where the surface crosses the cell's twelve edges.
// 2. Every grid edge the surface crosses is surrounded by four cells, all
//    of which have a vertex: join those four into a quad, turned to face
//    the edge's outside end.
//
// The result is mostly quads (split here into two triangles each), with
// about a third of marching tetrahedra's triangles, and no slivers from
// vertices bunched at one end of an edge.

import type { Grid } from "./grid.ts";
import { List, pushQuad, type Mesh } from "./mesh.ts";

/** The cube's twelve edges, as pairs of corners (corner c at offset
 * (c & 1, c >> 1 & 1, c >> 2 & 1)). */
const CUBE_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
] as const;

/**
 * Where to put a cell's vertex: `points` holds `count` crossings (xyz each)
 * of the surface with the cell's edges; the cell spans `corner` to
 * `corner` + h on each axis.
 */
export type Place = (points: Float64Array, count: number, corner: [number, number, number], h: number) => [number, number, number];

export function dual(grid: Grid, place: Place): Mesh {
  const { n, h, values } = grid;
  const positions = new List((k) => new Float32Array(k));
  const triangles = new List((k) => new Uint32Array(k));
  const vertexOf = new Int32Array(n * n * n).fill(-1);
  const points = new Float64Array(12 * 3);
  const value = new Float64Array(8);
  const pos: [number, number, number][] = Array.from({ length: 8 }, () => [0, 0, 0]);

  // 1. A vertex in every cell the surface passes through.
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          const ci = i + (c & 1);
          const cj = j + ((c >> 1) & 1);
          const ck = k + ((c >> 2) & 1);
          value[c] = values[grid.index(ci, cj, ck)]!;
          pos[c] = grid.position(ci, cj, ck);
          if (value[c]! < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let count = 0;
        for (const [a, b] of CUBE_EDGES) {
          const va = value[a]!;
          const vb = value[b]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const pa = pos[a]!;
          const pb = pos[b]!;
          points[count * 3] = pa[0] + t * (pb[0] - pa[0]);
          points[count * 3 + 1] = pa[1] + t * (pb[1] - pa[1]);
          points[count * 3 + 2] = pa[2] + t * (pb[2] - pa[2]);
          count++;
        }
        const v = place(points, count, pos[0]!, h);
        vertexOf[i + n * (j + n * k)] = positions.length / 3;
        positions.push(v[0], v[1], v[2]);
      }
    }
  }

  // 2. A quad around every crossed grid edge. For an edge along axis a, the
  // four cells around it are offset by (−1, −1), (0, −1), (0, 0), (−1, 0)
  // along the next two axes (b, c) = (a + 1, a + 2): anticlockwise seen
  // from the edge's far end, since e_b × e_c = e_a.
  const cell = [0, 0, 0];
  const OFFSETS = [[-1, -1], [0, -1], [0, 0], [-1, 0]] as const;
  const quad = [0, 0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    const at = [0, 0, 0];
    // The edge starts at lattice point `at` and runs one cell along a; the
    // cells around it need b and c from 1 to n − 1.
    for (at[a] = 0; at[a]! < n; at[a]!++) {
      for (at[b] = 1; at[b]! < n; at[b]!++) {
        for (at[c] = 1; at[c]! < n; at[c]!++) {
          const v0 = values[grid.index(at[0]!, at[1]!, at[2]!)]!;
          const end = [at[0]!, at[1]!, at[2]!];
          end[a]!++;
          const v1 = values[grid.index(end[0]!, end[1]!, end[2]!)]!;
          if (v0 < 0 === v1 < 0) continue;
          let missing = false;
          for (let q = 0; q < 4; q++) {
            cell[a] = at[a]!;
            cell[b] = at[b]! + OFFSETS[q]![0];
            cell[c] = at[c]! + OFFSETS[q]![1];
            const vi = vertexOf[cell[0]! + n * (cell[1]! + n * cell[2]!)]!;
            if (vi < 0) missing = true;
            quad[q] = vi;
          }
          if (missing) continue;
          // Inside at the start: the surface faces +a, the order as listed.
          if (v0 < 0) pushQuad(triangles, positions.data, quad[0]!, quad[1]!, quad[2]!, quad[3]!);
          else pushQuad(triangles, positions.data, quad[0]!, quad[3]!, quad[2]!, quad[1]!);
        }
      }
    }
  }
  return { positions: positions.done(), triangles: triangles.done() };
}
