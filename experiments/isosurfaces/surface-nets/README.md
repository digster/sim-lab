# Surface Nets

A dual method: instead of vertices on the grid's edges, one vertex inside
every cell the surface passes through, at the average of the points where
the surface crosses that cell's edges; then a quad around every grid edge
the surface crosses. Few, even triangles; but averages round sharp edges.

## The idea

Marching methods put the mesh's vertices on the grid's edges and its faces
inside the cells. Dual methods swap them:

1. **A vertex per cell.** Every cell whose corners are not all on one side
   contains some of the surface. Find where it crosses the cell's twelve
   edges (by linear interpolation, as in marching), and put the cell's
   vertex at the crossings' average.
2. **A quad per crossed edge.** Every grid edge the surface crosses is
   shared by four cells, each with a vertex: join those four in a quad,
   facing the edge's outside end.

The average always lies inside its cell, so the mesh cannot fold over, and
neighbouring vertices are about a cell apart, so the triangles are even.
Gibson (1998) went on to relax the vertices (each pulled towards its
neighbours, within its cell) for a smoother surface; this is the simplest
form, without the relaxation.

## How it works

[`mesher.ts`](mesher.ts) is one function, the average. The rest is the
dual scaffold shared with dual contouring,
[`../shared/dual.ts`](../shared/dual.ts): the vertex per crossed cell, then
for each axis the quads around crossed edges (the four cells at offsets
(−1, −1), (0, −1), (0, 0), (−1, 0) across it, in that order or reversed),
each split along its shorter diagonal.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Blobs, machined part, gyroid |
| Cells per side | The grid: 4 to 96 |
| Animate | Mesh again every frame as the shapes move |
| Wireframe, Shading | Show the triangles; faceted (each triangle's plane) or smooth (the field's gradient) |

## What to look for

- **Even triangles.** 2828 for the blobs at 32 cells, a third of marching
  tetrahedra's, and only 0.2% with an angle under 10°.
- **Rounded edges.** At a crease the crossings lie on two faces and their
  average sits between them, inside the shape: the machined part's edges
  are bevelled, and 99% of its points are within 0.32 cells of the surface
  where dual contouring's are within 0.11.
- **Curved surfaces sag a little.** The average of points on a curve lies
  inside it: on the blobs, 0.04 cells on average, more than either other
  mesher.
- **Pinches.** Where a cell holds two pieces of surface (both sides of a
  thin gyroid wall), it still gets one vertex, and the mesh pinches there
  (300 edges with four triangles at 48 cells).

## Limits

- No sharp features, and a slight shrinkage on curves (Gibson's relaxation
  makes it smoother, not more accurate).
- One vertex per cell: features thinner than a cell are merged or pinched.

## References

- Sarah F. Frisken Gibson, "Constrained elastic surface nets: generating
  smooth surfaces from binary segmented data", MICCAI (1998).
- Mikola Lysenko, "Smooth Voxel Terrain (Part 2)" (0fps.net, 2012): naive
  surface nets, as here.
