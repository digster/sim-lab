# Soft Bodies

A jelly cube to grab, throw and squash, three ways: a lattice of springs,
shape matching, and XPBD tetrahedra that keep their volume. Press on the
cube to grab it (let go while moving to throw it); press beside it to
orbit; press Space to drop a plate on it for a second.

## The problem

A soft body bends, squashes and wobbles, then returns to its shape. Two
things are hard about simulating it:

- **Volume.** Jelly, flesh and rubber hardly change volume: squeeze them
  and they bulge sideways. A model built from distances alone does not
  know this.
- **Inversion.** A hard squash can push a piece of the model through
  itself, turning it inside out; then the "restoring" forces point the
  wrong way and it may never recover.

## The algorithms

All three share [`shared/`](shared): the cube ([`body.ts`](shared/body.ts):
6×6×6 particles, 0.8 m across, split into 750 tetrahedra with 1115 edges;
the floor with friction, walls, grabbing, the plate), the WebGL2 view
([`view.ts`](shared/view.ts): jelly shading, picking, orbiting) and the
loop ([`sketch.ts`](shared/sketch.ts)). Each algorithm's `solver.ts` is one
step.

Measured with the property test's press (a plate at half the cube's
height for 1.5 s, then released for 2 s; [`tests/soft.test.mjs`](tests/soft.test.mjs)):

| Algorithm | Model | Volume under the plate | After release | Inside-out tetrahedra after | Time per frame (Node) |
|-----------|-------|------------------------|---------------|----------------------------|-----------------------|
| [Mass-Spring Lattice](mass-spring/README.md) | Springs on every edge | below zero (more of it inside out than not) | still below zero | 384 of 750 | 0.66 ms |
| [Shape Matching](shape-matching/README.md) | Pull towards the best-fitting rest shape | 57% | 97% | 0 | 0.04 ms |
| [XPBD Tetrahedra](xpbd-tetrahedra/README.md) | Edge and volume constraints | 92% | 100% | 0 | 1.23 ms |

## What to look for

- **Squash each one** (Space). The lattice is crushed through itself and
  stays crushed; shape matching is squeezed but springs straight back; the
  XPBD jelly bulges out sideways under the plate, keeping its volume.
- **Throw it.** Grab a corner and fling: the lattice and XPBD wobble
  locally where they hit the floor; shape matching wobbles as one piece.
- **Shape matching's two knobs**: *Rigid* gives a bouncing block; *Floppy*
  a lazy blob that still always finds its shape.

## Further reading

- Demetri Terzopoulos, John Platt, Alan Barr and Kurt Fleischer,
  "Elastically Deformable Models", SIGGRAPH (1987).
- Matthias Müller, Bruno Heidelberger, Matthias Teschner and Markus Gross,
  "Meshless Deformations Based on Shape Matching", SIGGRAPH (2005).
- Miles Macklin, Matthias Müller and Nuttapong Chentanez, "XPBD:
  Position-Based Simulation of Compliant Constrained Dynamics", Motion in
  Games (2016).
- Eftychios Sifakis and Jernej Barbič, "FEM Simulation of 3D Deformable
  Solids: A Practitioner's Guide to Theory, Discretization and Model
  Reduction", SIGGRAPH course (2012).
