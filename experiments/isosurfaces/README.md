# Isosurfaces

A shape given as a field, a number at every point of space (negative
inside, positive outside), drawn four ways: traced ray by ray with no mesh
at all, and turned into triangles from samples on a grid by marching
tetrahedra, surface nets and dual contouring. Smooth blobs that flow into
each other, a machined part with sharp edges, and a thin gyroid shell; the
wireframe shows each mesher's triangles. Drag to orbit, scroll to zoom.

## The problem

Many shapes are easiest to describe implicitly: "the points where f = 0".
Metaballs, the results of constructive solid geometry (min for "or", max
for "and"), scanned medical volumes, fluid simulations, procedural terrain
with caves, the level sets of any function. But a GPU draws triangles.
Two ways round that:

- **Don't mesh**: follow each pixel's ray until it finds f = 0. When f is a
  distance (how far the surface is, at least), the ray can safely step
  that far each time: sphere tracing.
- **Mesh it**: sample f on a grid and build triangles from the samples.
  A mesher sees only numbers at the grid's corners, so it has to guess
  where between them the surface runs. The guesses differ in where the
  vertices go (on the grid's edges, or inside its cells), how many and how
  well-shaped the triangles are, and what happens at sharp edges and at
  features thinner than a cell.

## The algorithms

All four use the same field ([`shared/field.ts`](shared/field.ts), and
[`shared/field.glsl`](shared/field.glsl) for the tracer; both shapes start
at the same moment and the same camera, so side by side they line up). The
meshers share the grid ([`shared/grid.ts`](shared/grid.ts)), the view
([`shared/view.ts`](shared/view.ts): faceted or smooth shading, the
wireframe, the grid's box) and the loop ([`shared/sketch.ts`](shared/sketch.ts));
surface nets and dual contouring also share the dual scaffold
([`shared/dual.ts`](shared/dual.ts)).

Measured at 32 cells per side, the shapes at time 0
([`tests/iso.test.mjs`](tests/iso.test.mjs) `--report`; "off the surface" is
|f| at vertices and triangle centres, in cells; times in Node, after
warming up):

| Algorithm | Vertices go | Triangles (blobs / part) | Slivers (an angle under 10°) | Off the surface, 99th percentile (blobs / part) | Time to mesh |
|-----------|-------------|--------------------------|------------------------------|--------------------------------------------------|--------------|
| [Sphere Tracing](sphere-tracing/README.md) (GLSL) | no mesh | none | none | exact to 0.0005 × the distance | per pixel, every frame |
| [Marching Tetrahedra](marching-tetrahedra/README.md) | on grid edges | 9100 / 22,976 | 10.6% / 10.7% | 0.06 / 0.26 | 5.5 ms |
| [Surface Nets](surface-nets/README.md) | in cells, at the crossings' average | 2828 / 7312 | 0.2% / 0.8% | 0.12 / 0.32 | 3.4 ms |
| [Dual Contouring](dual-contouring/README.md) | in cells, where the tangent planes meet | 2828 / 7312 | 0.2% / 2.1% | 0.06 / 0.11 | 3.7 ms |

All the meshes are closed, with a consistent outside, and agree on the
topology: the blobs are one sphere-like surface (Euler characteristic 2),
the machined part a surface with five holes through it (χ = −8).

## What to look for

- **Sharp edges** (*Machined part*, the dual contouring default). Marching
  tetrahedra and surface nets can only put vertices on grid edges or at
  averages, so the part's edges come out serrated or rounded; dual
  contouring puts them on the edges. On the flat faces, look at the
  shading: faceted shading shows every bump.
- **Triangle quality.** Marching tetrahedra makes three times the triangles
  of the dual methods, and one in ten is a sliver: a crossing near a grid
  corner pinches its triangles. The dual methods' quads stay even.
- **Thin walls** (*Gyroid*, its walls breathing between 0.03 and 0.15
  thick). When a wall is thinner than a cell, the samples can straddle it
  or miss it: holes open and close as it thins. Where a cell holds both
  sides of a wall, the dual methods give it one vertex and the mesh is
  pinched there (300 pinched edges at 48³); marching tetrahedra keeps its
  surfaces apart. The meshers then disagree on the
  topology: the samples do not settle it.
- **Resolution.** *Coarse (12 cells)* shows each method's character
  plainly; the sphere tracer has no resolution to lower.
- **Where sphere tracing works hard.** *Steps taken*: rays grazing a
  surface crawl along it, and the silhouettes light up.

## Further reading

- John C. Hart, "Sphere tracing: a geometric method for the antialiased ray
  tracing of implicit surfaces", The Visual Computer 12 (1996).
- William E. Lorensen and Harvey E. Cline, "Marching cubes: a high
  resolution 3D surface construction algorithm", SIGGRAPH (1987).
- Sarah F. Frisken Gibson, "Constrained elastic surface nets: generating
  smooth surfaces from binary segmented data", MICCAI (1998).
- Tao Ju, Frank Losasso, Scott Schaefer and Joe Warren, "Dual contouring of
  Hermite data", SIGGRAPH (2002).
- Leif Kobbelt, Mario Botsch, Ulrich Schwanecke and Hans-Peter Seidel,
  "Feature sensitive surface extraction from volume data", SIGGRAPH (2001):
  sharp features for marching cubes.
- Mikola Lysenko, "Smooth Voxel Terrain" (two parts, 0fps.net, 2012): the
  three meshing families compared.
- Inigo Quilez, articles on distance functions and the smooth minimum
  (iquilezles.org).
