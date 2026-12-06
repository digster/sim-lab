/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop the three meshers share: sample the field on the grid, mesh it
// with the algorithm's mesher, and draw the result. While the shape
// animates it is meshed again every frame; otherwise only when a parameter
// changes. Every couple of seconds the console reports the mesh's size, how
// long sampling and meshing took, how far it strays from the true surface
// and how many of its triangles are slivers.

import { field, SHAPES } from "./field.ts";
import { Grid } from "./grid.ts";
import { deviation, fieldNormals, slivers, type Mesher } from "./mesh.ts";
import { View } from "./view.ts";

export function sketch(mesher: Mesher, name: string): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
} {
  let view: View;
  let grid: Grid | null = null;
  let built = "";
  let lastReport = -Infinity;

  return {
    setup(lab: Lab): void {
      view = new View(lab);
    },
    draw(lab: Lab): void {
      const p = lab.params;
      const shape = Math.max(0, SHAPES.indexOf(String(p.shape ?? "Blobs") as (typeof SHAPES)[number]));
      const n = Math.round(Number(p.resolution ?? 32));
      const t = p.animate ? lab.time : 0;
      const smooth = String(p.shading ?? "").startsWith("Smooth");
      // Mesh again only when something it depends on changed.
      const key = JSON.stringify([p, t]);
      if (key !== built) {
        built = key;
        if (!grid || grid.n !== n) grid = new Grid(n);
        const f = field(shape, t);
        const t0 = performance.now();
        grid.sample(f);
        const t1 = performance.now();
        const mesh = mesher(grid, f, p);
        const t2 = performance.now();
        view.setMesh(mesh.positions, smooth ? fieldNormals(mesh, f) : new Float32Array(mesh.positions.length), mesh.triangles);
        if (lab.time - lastReport > 2) {
          lastReport = lab.time;
          const off = deviation(mesh, f, grid.h);
          const thin = slivers(mesh);
          console.log(
            `${name}: ${n}³ cells, ${mesh.triangles.length / 3} triangles, ${mesh.positions.length / 3} vertices; ` +
              `sampled in ${(t1 - t0).toFixed(1)} ms, meshed in ${(t2 - t1).toFixed(1)} ms; ` +
              `off the surface by ${off.mean.toFixed(3)} cells on average, ${off.p99.toFixed(2)} at the 99th percentile; ` +
              `${(thin.thin * 100).toFixed(1)}% of triangles have an angle under 10°`,
          );
        }
      }
      view.draw(lab, smooth, Boolean(p.wireframe));
    },
    pointer(event: LabPointerEvent): void {
      view.pointer(event);
    },
  };
}
