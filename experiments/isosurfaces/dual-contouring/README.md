# Dual Contouring

Surface nets' quads, but each cell's vertex goes where the surface's
tangent planes at the crossings meet: on a sharp edge where two faces meet,
at a corner where three do. Sharp features from samples that never land on
them.

## The idea

Besides where the surface crosses each cell edge, use which way it faces
there: the field's gradient gives the normal nᵢ at crossing pᵢ, and so a
plane the surface touches. (Points with normals are "Hermite data".) The
cell's vertex should lie on all those planes; with more planes than
unknowns, take the least-squares best, the minimum of the quadratic error
function (QEF):

    E(x) = Σᵢ (nᵢ · (x − pᵢ))²

On a crease the planes come in two families, and the best point is on
their line of intersection; at a corner, three families, and the best
point is the corner (Ju, Losasso, Schaefer and Warren, 2002).

**Flat regions.** Where all the normals agree, E does not change along the
surface: any point on the plane is as good, and solving naively can put
the vertex anywhere on it, cells away. So:

- solve relative to the crossings' average c (the "mass point"), and
- in the eigenvectors of AᵀA (A's rows the normals), invert only the
  eigenvalues above *cutoff*² × the largest (a truncated pseudo-inverse,
  Lindstrom 2000): directions the planes do not pin down stay at c.
- Optionally clamp the result to its cell.

## How it works

[`mesher.ts`](mesher.ts): `eigenSymmetric` (Jacobi rotations on the 3×3
AᵀA), `solveQef` (the mass point and truncated pseudo-inverse) and the
placement: normals by central differences of the field at each crossing,
the QEF, the clamp. The rest is the dual scaffold shared with surface nets,
[`../shared/dual.ts`](../shared/dual.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Blobs, machined part (the default here), gyroid |
| Cells per side | The grid: 4 to 96 |
| Singular value cutoff | Directions whose singular value is under this share of the largest are left at the mass point: 0 trusts every plane |
| Keep each vertex in its cell | Clamp the solution to the cell |
| Animate, Wireframe, Shading | As in the other meshers |

## What to look for

- **Sharp edges.** On the machined part at 32 cells, 99% of the mesh's
  points are within 0.11 cells of the surface; surface nets' within 0.32,
  marching tetrahedra's within 0.26. The box's edges and the rims of the
  holes come out crisp.
- **The safeguards matter.** *Unclamped, no cutoff*: nearly flat cells let
  vertices fly along their plane, up to 3.8 cells off the surface, and
  spikes appear. With the defaults the worst is 0.26 cells.
- **The clamp has a price.** A corner can lie just outside its own cell;
  clamped, it is pulled back (the worst point is 0.26 cells off with the
  clamp, 0.20 without it, defaults otherwise).
- **Same topology as surface nets**, including the pinches where a thin
  gyroid wall puts two sheets in one cell.

## Limits

- Needs the gradient at every crossing: from the field (here by central
  differences) or stored with the samples.
- One vertex per cell: features thinner than a cell pinch or vanish
  (manifold variants split such cells: Schaefer, Ju and Warren, 2007).
- The triangles at a feature can be thin, and a quad split along the wrong
  diagonal can cut across a crease.

## References

- Tao Ju, Frank Losasso, Scott Schaefer and Joe Warren, "Dual contouring of
  Hermite data", SIGGRAPH (2002).
- Peter Lindstrom, "Out-of-core simplification of large polygonal models",
  SIGGRAPH (2000): solving the QEF with a truncated pseudo-inverse.
- Leif Kobbelt, Mario Botsch, Ulrich Schwanecke and Hans-Peter Seidel,
  "Feature sensitive surface extraction from volume data", SIGGRAPH
  (2001).
- Scott Schaefer, Tao Ju and Joe Warren, "Manifold dual contouring", IEEE
  Transactions on Visualization and Computer Graphics 13 (2007).
- BorisTheBrave, "Dual Contouring Tutorial" (boristhebrave.com, 2018): a
  readable walk-through.
