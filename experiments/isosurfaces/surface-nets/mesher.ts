// Surface nets (Gibson, 1998, in its simplest form): each cell's vertex is
// the average of the points where the surface crosses the cell's edges.
// Everything else is the shared dual scaffold (../shared/dual.ts).
//
// The average always lies inside the cell, so the mesh can never fold over
// or spike, and the triangles come out evenly sized. But an average sits
// on the surface only where the surface is flat across the cell: at a
// sharp edge or corner the crossings lie on two or three faces, and their
// average is pulled inwards, rounding the edge off.

import type { Field } from "../shared/field.ts";
import type { Grid } from "../shared/grid.ts";
import { dual } from "../shared/dual.ts";
import type { Mesh } from "../shared/mesh.ts";

export function mesh(grid: Grid, _field: Field): Mesh {
  return dual(grid, (points, count) => {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < count; i++) {
      x += points[i * 3]!;
      y += points[i * 3 + 1]!;
      z += points[i * 3 + 2]!;
    }
    return [x / count, y / count, z / count];
  });
}
