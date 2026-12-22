# A City by Cutting

One piece of land, cut in two, and in two again.

## The idea

Much of the world's land was divided like this: a large field is sold in halves, with a road between; each half is
divided again, with a lane; and at last there are plots, each with a front on something.

1. Take the largest piece. Find the longer way across it.
2. Cut it in two **square to that**, near the middle. Leave a street between, narrower at every level.
3. When a piece is the size of a **block**, stop leaving streets, and cut on until the pieces are **plots**.
4. Build on every plot: high near the middle of town, low further out, with a good deal of chance.

Cutting across the longer way keeps pieces from getting thin. Cutting *exactly* in the middle and *exactly* square gives a
grid; let it stray a little, and it is an old town.

## How it works

[`lots.ts`](lots.ts): pieces are convex shapes given by their corners. `half` keeps the part on one side of a line,
`inset` moves all sides inwards (by halving once for each side), `lengthways` finds the tightest box round a shape. With
these three `City.step` is a dozen lines.

*Rings and rays* begins with 24 pieces round a square, instead of one.

[`main.ts`](main.ts) turns the plan into one mesh: walls, roofs, a strip of glass for every floor, trees in the parks.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Layout | A grid, rings and rays, or an old town's outline |
| Size of a block | How soon streets stop |
| Crookedness | How far cuts stray from the middle and from square |
| Highest in the middle, Height falls off within | |
| Parks | |

## What to look for

- **The order of streets**: the first cut is the widest avenue, and you can still tell the third from the fourth.
- **Quick.** 600 m by 600 m, some 60 streets and 800 to 1,000 buildings, in 13 to 30 ms.
- **Crookedness alone** takes it from New York to York.
- **No dead ends.** Every street ends at an older one; that is the mark of this method, and of land sold in halves.

## Limits

- Nothing lives here. Streets do not lead where people want to go. For a town that has reasons, see [Self-Organising
  Cities](../../cities/README.md).
- Pieces must stay convex: no lakes, no winding river.

## References

- Yoav Parish and Pascal Müller, "Procedural Modeling of Cities", SIGGRAPH (2001).
- Carlos Vanegas, Tom Kelly, Basil Weber, Jan Halatsch, Daniel Aliaga and Pascal Müller, "Procedural Generation of Parcels
  in Urban Modeling", Eurographics (2012).
