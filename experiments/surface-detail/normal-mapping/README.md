# Normal Mapping

Light the flat polygon as if it were bumpy. The cheapest trick, and the
most used: almost every surface in a modern game has a normal map.

## The idea

How bright a matte surface looks depends on the angle between its normal
and the light. So a flat polygon can look bumpy if each pixel is lit with
the normal the bumpy surface would have had there. Blinn (1978) perturbed
the normal by the slope of a height function ("bump mapping"); games
today precompute the perturbed normals into a texture, a **normal map**,
and read one per pixel.

Here the normal comes straight from the height field: its slope by central
differences, `n = normalize(−∂h/∂x · depth, 1, −∂h/∂z · depth)`
(`heightNormal` in [`../shared/surface.glsl`](../shared/surface.glsl)).

## How it works

[`surface.frag`](surface.frag): find where the view ray meets the slab's
flat top, take the height field's normal there, and light the point with
it. Everything else is as flat as the polygon: the colour is read where
the ray met the plane.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pattern | Bricks, cobblestones or sand ripples (shared by all four) |
| Relief depth | How deep the height field is; here it only steepens the normals |
| Sun height | Lower suns exaggerate the shading |
| Show | Everything; flat (the same with the plain upward normal, so you see what the normal map adds); or the normal map itself, stored as games store it (xyz → rgb) |

## What to look for

- **Face on, it works.** From above, with a sun at an angle, the bricks
  read as raised.
- **Low, it is a painting.** Orbit down: the mortar lines stay exactly in
  place however you look, and no brick hides another.
- **No shadows.** With a low sun the far side of each brick is darker
  (it faces away), but the mortar next to it is not shadowed.
- *Show: The normal map* shows the bluish-purple texture familiar from game
  assets: flat areas point straight up (0.5, 0.5, 1).

## Limits

Lighting only: no parallax, occlusion, self-shadowing or silhouette.

## References

- James F. Blinn, "Simulation of Wrinkled Surfaces", SIGGRAPH (1978).
- Mark Peercy, John Airey and Brian Cabral, "Efficient Bump Mapping
  Hardware", SIGGRAPH (1997).
