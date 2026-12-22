# Optimal Transport

Of all the ways to rearrange even light into the picture, find the one that
moves it least. That one, it turns out, is a surface.

## The idea

In 1781 Gaspard Monge asked how to move a pile of earth into a given shape
with the least work. Two centuries later Yann Brenier proved that, with work
measured as distance squared, the best plan is always the **gradient of a
convex function**: `T = ∇u`. Glass sends light by the gradient of its height.
So the cheapest way of moving the light is one a sheet of glass can do
exactly, and there is nothing to lose when turning it into a surface.

## How it works

`u` must squeeze area by the brightness of the place it sends light to, the
**Monge-Ampère equation**:

`u_xx u_yy − u_xy² = 1 / g(∇u)`,

with `g` the picture. In [`solver.ts`](solver.ts), `u = |x|²/2 + v`, so `v = 0`
is "leave the light alone". Each round:

1. Measure the squeeze at every corner by finite differences, and by how
   much it misses, as a logarithm: `r = −log(det ∇²u · g(∇u))`.
2. Solve `∇² δ = r` and add `pace × δ` to `v`. Near `v = 0` the equation is
   the Poisson equation, so this is close to Newton's method.
3. Show the picture a little sharper than last round: from a blur of 12
   pixels down to 0.8, so large moves come before small ones.

The rays' landing points `∇u` then give the glass, as in
[Mesh Morph](../mesh-morph/README.md).

## Parameters

As in [Mesh Morph](../mesh-morph/README.md).

## What to look for

- **It cannot fold.** A convex `u` never sends two rays to the same place,
  so the lens has no overlapping light, however hard the picture.
- **It is a little softer** than the other two on fine lettering (13%
  error against 9% and 4%): the squeeze is measured over three corners, and
  the picture is never shown to it sharper than 0.8 pixels.
- **Close to Mesh Morph's glass.** Both spread their corrections with a
  Poisson equation; this one's map is a gradient by construction, that one's
  only nearly.

## Limits

- Where the picture jumps, the true map has a crease; finite differences
  round it off. Semi-discrete methods (Lévy, 2015) keep it sharp.
- A solution exists only if the light's outline is convex (here a square).

## References

- Yann Brenier, "Polar factorization and monotone rearrangement of
  vector-valued functions", Communications on Pure and Applied Mathematics
  44 (1991).
- Yuliy Schwartzburg et al., "High-contrast Computational Caustic Design",
  SIGGRAPH (2014).
- Jean-David Benamou, Brittany Froese and Adam Oberman, "Two numerical
  methods for the elliptic Monge-Ampère equation", ESAIM M2AN 44 (2010).
