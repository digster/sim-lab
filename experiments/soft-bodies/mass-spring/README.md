# Mass-Spring Lattice

Every edge of the cube's tetrahedra is a damped spring, and the particles
are stepped forward in time: the oldest soft-body method, and the one that
can be crushed inside out.

## The idea

Join the particles with springs along every edge of the tetrahedra (the
lattice's edges, face diagonals and cell diagonals), each pulling its ends
towards its rest length with Hooke's law plus damping along the spring.
Sum the forces, add gravity, and step with symplectic Euler (velocity,
then position). It is the same method as Cloth's Explicit Springs, in 3D.

Nothing in it measures volume. Diagonal springs resist shearing, but a
cell can be flattened without stretching its springs much, and once a
particle is pushed past its neighbours the springs pull it the wrong way:
the cell is inverted and stays so.

## How it works

[`solver.ts`](solver.ts): *Substeps* explicit steps per frame, each
summing every spring's force (k (l − l₀) + c × relative speed) and moving
the particles, then the shared floor, walls, plate and grab
([`../shared/body.ts`](../shared/body.ts), `constrain`).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Particles per side | Resolution of the lattice (shared) |
| Spring stiffness | k, in N/m |
| Spring damping | c, in N·s/m |
| Substeps per frame | Explicit steps need to be small for stiff springs |

## What to look for

- **Crushed for good**: press Space. Measured (the property test's press
  at half height): the total signed volume falls below zero under the
  plate (more of the lattice is inside out than not) and stays there after
  release, with 384 of the 750 tetrahedra inverted.
- **Wobble**: thrown, it jiggles convincingly, as long as nothing squashes
  it hard.

## Limits

- No volume preservation, no recovery from inversion.
- Explicit steps: stiff springs need many substeps (see Cloth's Explicit
  Springs for the limit, set by stiffness and damping together).

## References

- Demetri Terzopoulos, John Platt, Alan Barr and Kurt Fleischer,
  "Elastically Deformable Models", SIGGRAPH (1987).
- Andrew Nealen, Matthias Müller, Richard Keiser, Eddy Boxerman and Mark
  Carlson, "Physically Based Deformable Models in Computer Graphics",
  Computer Graphics Forum (2006).
