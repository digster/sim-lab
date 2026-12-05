# Parallax Mapping

Shift the texture by the height under it, so deeper parts slide away as
you move. One extra lookup buys a sense of depth.

## The idea

The view ray meets the flat polygon at `uv`. The real surface lies below
the polygon, by `(1 − h(uv)) · depth` here; had the ray gone on down to
it, it would have travelled further across, by that depth times the slope
of the view ray. Parallax mapping (Kaneko et al., 2001) makes that guess
from the height at the point it already has:

```
uv' = uv − (v.xz / v.y) · (1 − h(uv)) · depth          (v towards the eye, y up)
```

and colours and lights the point at `uv'` instead. Deep parts (mortar,
the gaps between cobbles) shift more than high ones, so as you orbit they
move against each other, as real relief does.

It is one guess from one height. Where the height changes quickly (brick
edges) the guess lands in the wrong place, and at grazing angles `v.y` is
small, so the shift grows without limit and the texture smears. **Offset
limiting** (Welsh, 2004) drops the division by `v.y`: the shift can never
exceed the depth, so grazing views stay stable, at the cost of less
parallax.

## How it works

[`surface.frag`](surface.frag): the plane hit, the height there, the shift
above (with or without the division), then the colour and the normal-map
lighting at the shifted point.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pattern, Relief depth, Sun height | As in the other algorithms |
| Offset limiting | Drop the division by `v.y`: steadier, shallower |

## What to look for

- **Depth, from above.** Orbit gently near the top view: the mortar lines
  slide against the bricks.
- **Smearing.** Orbit low: bricks stretch towards the viewer and their
  edges tear. Turn on *Offset limiting*: the tearing stops and so does
  most of the depth.
- **Cobblestones** suffer most: their heights change fast at every edge.

## Limits

No occlusion, no self-shadowing, no silhouette; the shift is right only
where the height varies slowly.

## References

- Tomomichi Kaneko et al., "Detailed Shape Representation with Parallax
  Mapping", ICAT (2001).
- Terry Welsh, "Parallax Mapping with Offset Limiting: A Per-Pixel
  Approximation of Uneven Surfaces" (2004).
