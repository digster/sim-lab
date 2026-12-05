# Displacement

The reference: the relief as real geometry, ray-marched through, with real
shadows and a real outline.

## The idea

Inside the slab's square, the solid is everything below the height field:
`y < −depth · (1 − h(x, z))`. Nothing is faked: a ray from the camera is
stepped through the box that holds the relief until a sample falls inside
the solid, then a binary search finds the crossing to a fraction of a step.
A ray that enters the box through its side below the surface has hit the
slab's side wall. Shadows march the same way towards the sun.

Games get the same picture by tessellating the polygon into many small
triangles and moving their vertices by the height map (hardware
tessellation, or the micro-polygon geometry of recent engines). Either way
the relief is real, which is what the other three algorithms approximate.

## How it works

[`surface.frag`](surface.frag):

- `solid`: inside the square and below the height field.
- `traceRelief`: clip the ray to the relief's box; if its entry is already
  solid it came through a side wall; else *March steps* equal steps, then
  eight halvings.
- `sunShadow`: 64 steps towards the sun until above the slab.
- The colour and lighting at the hit, with the real shadow.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pattern, Relief depth, Sun height | As in the other algorithms |
| March steps | Steps through the relief box; too few can step over thin features |
| Show | Everything, or the shadows alone |

## What to look for

- **The edge.** The front edge of the slab shows each brick's profile, or
  the ripples' sawtooth: the outline is the relief's own.
- **Everything holds up.** Orbit as low as you like.
- **Compare with Parallax Occlusion.** With linked cameras the two agree
  well inside the slab; they differ at the edges and at grazing angles,
  where only real geometry is right.

## Limits

- Costly: a march per pixel through the geometry, and another per pixel
  for the shadow.
- Fixed steps, like parallax occlusion; an adaptive march (or a distance
  bound) would take fewer.

## References

- Robert L. Cook, "Shade Trees", SIGGRAPH (1984): displacement maps.
- Brian Karis, Rune Stubbe and Graham Wihlidal, "Nanite: A Deep Dive",
  SIGGRAPH course (2021): displaced micro-geometry in a game engine.
