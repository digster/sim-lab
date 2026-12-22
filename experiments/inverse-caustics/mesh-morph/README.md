# Mesh Morph

A grid over the picture is pushed about until every square deserves the
light it gets; then the glass that aims there is found.

## The idea

Lay a grid over the table with one square for each square of glass. All the
glass's squares carry the same light, so on the table a square should be
small where the picture is bright and large where it is dark. Start with an
even grid, see which squares cover too much of the picture's light, and make
them give up room. When every square covers its fair share, the grid's
corners say where the glass must send its rays.

## How it works

Each round ([`solver.ts`](solver.ts)):

1. For every square, `excess = (picture under it) × (its area) − 1`.
2. Solve `∇²φ = excess` ([`poisson`](../shared/optics.ts), by cosine
   waves). `φ` spreads each square's complaint over the whole grid, so far
   parts make room too.
3. Move each corner by `−pace × ∇φ`: the flow has divergence `−excess`, so
   greedy squares shrink. Corners on the rim only slide along it.

Then `sculpt` turns corners into glass. Snell's law gives the slope that
sends each ray where it should go: the surface's normal lies along
`η i − t`, with `i` and `t` the directions inside and outside. The surface
with those slopes is another Poisson equation, `∇²h = ∇ · slopes`, solved
twice because where a ray leaves depends on the height it leaves from.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | A preset to start from; drawing changes it |
| Table below the glass | In widths of the glass: further needs less relief, and blurs more |
| Light left in the dark parts | How black black may be |
| Sun's width | 0.53° is the real sun; 0 is a point |
| How far each round goes | Higher settles faster; near 1 it can fold |
| Show some rays | |

## What to look for

- **The first ten rounds** do nearly all the work: the error falls from 72%
  to 15% on the cat.
- **Halos** beside sharp edges: a square can only be one size, so an edge is
  smeared over a square or two.

## Limits

- The corners' map is not exactly the slope of any surface. The part that is
  not (its curl) is dropped when the glass is found. It is small here
  because the pushes are gradients, but it adds up over rounds.
- The picture can be no finer than the grid.

## References

- Yonghao Yue et al., "Poisson-Based Continuous Surface Generation for
  Goal-Based Caustics" (2014).
- Matt Ferraro, "Hiding Images in Plain Sight" (2021), whose method this
  follows: <https://mattferraro.dev/posts/caustics-engineering>.
