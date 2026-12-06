# Marching Tetrahedra

Every grid cell is cut into six tetrahedra, and in each one the surface is
a triangle or a quad, with its corners on the tetrahedron's edges where the
field changes sign. Simple, with no special cases, and the mesh always
closes; but it makes many triangles, often thin ones.

## The idea

The field is known only at the grid's corners. Inside a tetrahedron, take
it to change linearly; then the surface f = 0 is flat there, and cuts the
edges whose two ends have opposite signs. With four corners each inside
(f < 0) or outside, there are only three cases:

- all on one side: nothing;
- one corner alone: the surface cuts its three edges, one triangle;
- two and two: it cuts four edges, a quad (two triangles).

On a cut edge from a to b, the crossing is where the line between the two
values reaches zero: t = f(a) / (f(a) − f(b)).

Marching cubes (Lorensen and Cline, 1987) does the same per cube, with a
256-case table, and some cases are ambiguous: on a face with two diagonal
corners inside, the surface could join them or separate them, and two
neighbouring cubes that guess differently leave a hole. A tetrahedron has
no ambiguous cases. The six used here (Kuhn's subdivision) all share the
cube's diagonal from corner 0 to corner 7, so every cube cuts each of its
faces along the same diagonal as its neighbour: the meshes of neighbouring
cubes fit edge to edge.

## How it works

[`mesher.ts`](mesher.ts): for every cell not wholly inside or outside, the
six tetrahedra; for each, its polygon of cut edges, turned to face from the
inside corners to the outside ones, and its vertices. A vertex is made once
per cut grid edge (a map from the pair of grid points) and shared by every
tetrahedron around that edge, which is what makes the mesh closed.

The facing is decided on the cut edges' midpoints, not the crossings: a
crossing next to a grid corner can make the real polygon so thin that its
normal is noise. (A first version did that, and left 315 open edges in the
gyroid.)

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Blobs, machined part, gyroid |
| Cells per side | The grid: 4 to 96 |
| Animate | Mesh again every frame as the shapes move |
| Wireframe, Shading | Show the triangles; faceted (each triangle's plane) or smooth (the field's gradient) |

## What to look for

- **Many triangles.** At 32 cells, 9100 for the blobs, three times the
  dual methods' 2828.
- **Slivers.** 10.6% of the triangles have an angle under 10° (the dual
  methods: 0.2%): where a crossing lands near a grid corner, the
  triangles there are squeezed.
- **Sharp edges serrated.** On the machined part, vertices can only lie on
  grid edges, so a crease that runs across cells is cut into steps.
- **Thin walls kept apart.** On the gyroid the mesh stays manifold (every
  edge has exactly two triangles), where the dual methods pinch.

## Limits

- No sharp features: every vertex is on a grid edge.
- Many, uneven triangles; meshes usually need simplifying or smoothing
  afterwards.
- Linear interpolation along edges assumes the field is nearly linear over
  a cell.

## References

- Akio Doi and Akio Koide, "An efficient method of triangulating
  equi-valued surfaces by using tetrahedral cells", IEICE Transactions on
  Information and Systems E74-D (1991).
- William E. Lorensen and Harvey E. Cline, "Marching cubes: a high
  resolution 3D surface construction algorithm", SIGGRAPH (1987).
- Paul Bourke, "Polygonising a scalar field using tetrahedrons" (1997).
