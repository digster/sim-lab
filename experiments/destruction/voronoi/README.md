# Pre-Cut Voronoi

The panel is cut into pieces before anything happens. The impact only
decides how many of the cuts open.

## The idea

Working out where a crack goes is expensive, and in a game nobody checks. So
an artist, or a program, cuts the wall into pieces ahead of time, hides the
joints, and at the moment of impact lets some of the pieces go. The usual
cut is a **Voronoi diagram**: scatter seeds, and give each the points nearer
to it than to any other. The cells are convex, they fill the panel exactly,
and crowding the seeds round the hit gives small shards there and large
ones further out, which looks like glass.

What no pre-cut method has is a reason for the crack. Here the ball's energy
stands in for one: making new surface costs energy (Griffith's idea, 1921),
so the ball buys cuts, nearest first, until a set share of its energy is
spent.

## How it works

1. **Cut** ([`../shared/cells.ts`](../shared/cells.ts), `voronoi`): each
   cell starts as the whole panel and is clipped by the line halfway to each
   other seed, nearest first, stopping when no further seed can reach it.
   For wood the plane is squashed along the grain first, so cells come out
   long.
2. **Open** ([`model.ts`](model.ts), `shatter`): edges are sorted by their
   distance from the hit (blurred a little); each costs its area times the
   material's toughness, until the budget is gone. The ball slows by the
   energy spent.
3. **Let go**: a flood fill from the frame through uncut edges finds what
   still holds. The rest is freed.
4. **Share the blow**: freed pieces near the hit leave with the ball,
   further ones more slowly (a Gaussian weight), and the ball loses exactly
   the momentum they gain.
5. **Fall** ([`../shared/pieces.ts`](../shared/pieces.ts)): rigid prisms
   with sequential-impulse contacts. Steel bars
   ([`../shared/steel.ts`](../shared/steel.ts)) are springs across the cuts
   that yield, stretch and snap.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Panel | Glass, concrete, wood, or concrete with steel bars |
| Ball speed, Ball mass | The energy: ½ m v² |
| Held | In a frame all round, or standing on its foot |
| Cuts made | Suited to the material (rings for glass, even for concrete, along the grain for wood), evenly, or always round the hit |
| Pieces | How many cells |
| Energy spent on cracks | The share of the ball's energy that buys cuts |
| Slow motion | How many times slower than life while the ball goes through |

## What to look for

- **The hole is round**, whatever the frame does, because distance from the
  hit is all that orders the cuts. Compare with *Breakable Bonds*, where the
  frame changes the pattern.
- **A second ball** (click the panel again) opens cuts from the new point;
  the cells do not change, so glass hit away from its rings breaks into the
  large, wrong-looking pieces of the outer pattern.
- **Share at 0.05**: the ball bounces off a few cracked cells.

## Limits

- No stress: a corner that should snap off under its own weight hangs there
  as long as one uncut edge reaches the frame.
- Pieces cannot break again.
- Pieces touch each other through small balls inside their corners, so an
  edge lying across an edge can sink in a little.

## References

- Alan Griffith, "The Phenomena of Rupture and Flow in Solids" (1921).
- Erin Catto, "Iterative Dynamics with Temporal Coherence" (2005):
  sequential impulses.
- Matthias Müller et al., "Real Time Dynamic Fracture with Volumetric
  Approximate Convex Decompositions", SIGGRAPH (2013).
