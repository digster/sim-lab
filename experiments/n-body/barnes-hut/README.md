# Barnes-Hut

A quadtree over the stars: a clump far enough away pulls as one body at
its centre of mass, so each star sums a few dozen pulls instead of
thousands. N log N work instead of N², at the price of a small error that
the opening angle θ controls. The tree is drawn over the stars.

## The idea

Seen from far away, a galaxy pulls almost exactly like a single body of
the same mass at its centre of mass. Barnes and Hut (1986) turned that
into an algorithm:

1. **Build a tree.** Take the square around all the stars; split it into
   four quarters, and split each quarter again while it holds more than
   one star. Every node remembers its total mass and centre of mass.
2. **Walk it for each star.** Start at the root. If a node is far enough
   away, its size s seen from distance d below the **opening angle**,
   s/d < θ, take its pull as one body at its centre of mass. Otherwise
   open it and look at its four children.

A distant galaxy becomes a handful of nodes; only the neighbourhood is
summed star by star. The depth of the tree grows as log N, so the work
grows as N log N. θ = 0 opens everything and gives back the direct sum
(slowly); larger θ is faster and less accurate.

## How it works

[`tree.ts`](tree.ts):

- `Quadtree`: nodes in flat typed arrays (centre, half-size, mass, centre
  of mass, first child, body), rebuilt every step. `insert` walks down,
  splitting an occupied leaf and pushing its star down; `summarise` adds
  up masses bottom up.
- `accelerate`: for each star, a walk with an explicit stack, applying the
  opening criterion (s² < θ² d², without a square root).

Everything else (galaxies, leapfrog, drawing) is shared with the direct sum
([`../shared/`](../shared)); [`main.ts`](main.ts) adds the tree's squares
over the stars, painted into the same light buffer as the stars (stroking
them as canvas paths took WebKit about 35 ms a frame).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Stars | 200 to 20,000 |
| Opening angle θ | 0: the exact direct sum; 0.5: the usual choice; 1 and above: fast and rough |
| Show the tree | Draws every node at least 4 (CSS) pixels across |
| Closest approach, Spins, Disk's share, Softening, Steps per frame | As in the direct sum |

## What to look for

- **The tree follows the stars.** Dense cores are divided into tiny
  squares; empty space is a few big ones. Watch it reshape as the galaxies
  meet.
- **Speed.** Measured in Node: at 2000 stars, 2.1 ms a step (θ = 0.5)
  against the direct sum's 3.0 ms; at 5000, 7.2 against 19.4; at 10,000,
  15.9 against 77.9. The saving grows with N.
- **Accuracy.** Against the direct sum at 1500 stars, the force error
  averages 0.2% at θ = 0.5 (3.9% at worst) and 1.1% at θ = 1 (46% at
  worst). At θ = 0 it matches to rounding error (the test checks 10⁻⁹).
- **What the error does.** Over the collision at 5000 stars, the energy
  error reaches 0.39% at θ = 0.5 and 2.0% at θ = 1 (the direct sum:
  0.007%), and momentum drifts by 1.5 × 10⁻³ of Σ m|v|: a star's pull on a
  clump and the clump's pull on the star are no longer equal and opposite.

## Limits

- The tree is rebuilt every step, single-threaded; real codes update it,
  build it in parallel, and use multipole expansions (not just the centre
  of mass) for better accuracy at the same θ.
- The simple s/d criterion can fail for a star near the edge of a big node
  whose centre of mass is far away; production codes use safer criteria.
- 2D quadtree; in 3D it is an octree, the same algorithm.

## References

- Josh Barnes and Piet Hut, "A hierarchical O(N log N) force-calculation
  algorithm", Nature 324 (1986).
- Leslie Greengard and Vladimir Rokhlin, "A fast algorithm for particle
  simulations", Journal of Computational Physics 73 (1987): the fast
  multipole method, the tree code's more accurate relative.
- Joshua Barnes, "A modified tree code: don't laugh; it runs", Journal of
  Computational Physics 87 (1990).
- Volker Springel, "The cosmological simulation code GADGET-2", Monthly
  Notices of the Royal Astronomical Society 364 (2005): a tree code used
  for cosmology.
