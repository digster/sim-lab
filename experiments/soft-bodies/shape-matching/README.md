# Shape Matching

No springs: every step, find the rigid motion that best fits the rest
shape to where the particles are now, and pull each particle towards where
that puts it (Müller, Heidelberger, Teschner and Gross, 2005). It cannot
tangle or invert, and it always springs back.

## The idea

Given the particles' rest positions x⁰ and current positions x, find the
translation and rotation that move the rest shape as close as possible
(least squares) to the particles: the translation takes the rest centre of
mass c⁰ to the current one c, and the rotation R is the rotational part of

    A = Σ m (x − c)(x⁰ − c⁰)ᵀ.

That gives every particle a **goal**, g = R (x⁰ − c⁰) + c: where it would
be if the body moved rigidly. Pull each particle part of the way there,

    v ← v + α (g − x)/h + h a,    x ← x + h v,

with α the stiffness (1 snaps straight to the goal). Because the goals
always form an undeformed copy of the body, nothing can tangle or turn
inside out, and the body always returns to its shape.

**Rotation.** R comes from Müller, Bender, Chentanez and Macklin's
iterative method (2016): start from last step's rotation (as a quaternion)
and turn it towards A a few times; robust even when A is degenerate.

**More than rigid.** One rigid goal makes the body wobble as a block. The
linear version blends R with the best linear map A·(Σ q qᵀ)⁻¹, scaled to
determinant 1 to keep the volume, by β: the goal can then stretch and
shear as well.

## How it works

[`solver.ts`](solver.ts): each substep, the centre of mass, A, the
rotation (6 iterations), the blended goal transform, and the pull towards
the goals; then the shared floor, walls, plate and grab.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Particles per side | Shared |
| Pull towards the shape (α) | Stiffness: 1 rigid, small values floppy |
| Allow stretch and shear (β) | 0: only rigid motion as the goal; towards 1: linear deformations too |
| Substeps per frame | Steps per frame |

## What to look for

- **Always back to shape**: press Space. Measured: squeezed to 57% of its
  volume under the plate, it returns to 97% within two seconds of release,
  with no tetrahedron inside out.
- **One piece**: it wobbles as a whole; a dent where a corner hits the
  floor does not stay local. (Several overlapping clusters fix that, at
  more cost.)
- **Cheap**: 0.04 ms a frame in Node, twenty times cheaper than the
  others here: there is no per-edge work at all.

## Limits

- One cluster: no local deformation, no bending of long shapes.
- Not physically based: α and β are not material constants, and depend on
  the step.

## References

- Matthias Müller, Bruno Heidelberger, Matthias Teschner and Markus Gross,
  "Meshless Deformations Based on Shape Matching", SIGGRAPH (2005).
- Matthias Müller, Jan Bender, Nuttapong Chentanez and Miles Macklin, "A
  Robust Method to Extract the Rotational Part of Deformations", Motion in
  Games (2016).
