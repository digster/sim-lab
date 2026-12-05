# Shell Fur

A ball of fur, marched strand by strand through the fur layer.

## The idea

Games draw fur as a stack of transparent **shells** over the skin: copies
of the surface pushed out a little further each time, each with a pattern
of dots where strands cross it (Lengyel et al., 2001). Seen together they
look like a dense pile of strands.

Here the shells are continuous. The ray is marched through the layer
between the skin and the fur's tips, and at each step the point is tested
against the strands near it:

- **Roots** are scattered over the sphere: jittered points on a 3D grid,
  projected onto the sphere, so there is no seam and no crowding at the
  poles.
- A strand **tapers** from root to tip.
- It **bends**: its direction at height `h` is the root's, pushed by
  gravity (and a breeze) by an amount growing with `h²`, the way a
  cantilever bends under its own weight.
- The first strand the ray meets is lit as a fibre (Kajiya and Kay: a
  diffuse term from `sin(t, l)` and a highlight in the cone round the
  strand) and **darkened the deeper it is** in the fur: light from outside
  reaches the tips but hardly the roots. That self-shadowing is most of what
  makes fur look soft.

## How it works

All in [`fur.frag`](fur.frag): `strandAt` bends a strand; `nearestStrand`
checks the 27 grid cells around a point for the nearest strand and returns
the distance in strand radii; `main` marches *March steps* steps from the
fur's outer sphere to the skin and shades the first strand it meets.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Fur colour | The strands' colour, varied a little per strand |
| Fur length | The layer's depth |
| Strands | Roots per unit (density) |
| Droop | How much gravity bends the strands |
| Breeze | A gentle, changing sideways push |
| March steps | Samples through the layer; too few miss thin strands |

## What to look for

- **Soft from shadow.** The deep, dark gaps between bright tips: turn the
  fur length down to a *Short velvet pile* and it turns from fur to plush.
- **Gravity.** Strands part at the crown and hang at the sides; raise the
  droop for *Long shaggy*.
- **The breeze** ruffles the tips.

## Limits

- Strands are straight-sided cones bent along one curve; no clumping, no
  curl.
- One hit per ray: strands are opaque, with no light passing through them.
- Shadows from the key light are only by depth, not traced.

## References

- Jerome Lengyel, Emil Praun, Adam Finkelstein and Hugues Hoppe, "Real-Time
  Fur over Arbitrary Surfaces", I3D (2001).
- James T. Kajiya and Timothy L. Kay, "Rendering Fur with Three Dimensional
  Textures", SIGGRAPH (1989).
