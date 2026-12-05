# Parallax Occlusion Mapping

March the view ray down through the height field, still on the flat
polygon. Bumps hide what is behind them and shade each other.

## The idea

Instead of guessing where the view ray meets the relief, follow it
(Tatarchuk, 2006; Brawley and Tatarchuk, 2004). From where it meets the
polygon, step down through the height field in equal layers of depth,
moving across the texture as the ray does, and stop at the first step that
is below the surface. Between that step and the one before, the ray
crossed the surface: interpolate linearly to find where.

Because the ray stops at the first bump it reaches, bumps hide what is
behind them. A second march, from the point found towards the sun, asks
whether a bump is in the way: **self-shadowing**. How far the shadow ray
dips under the surface softens the shadow's edge.

The polygon is still flat, so nothing sticks out past its edge, and the
march has a fixed number of layers: too few and the relief shows as
terraces.

## How it works

[`surface.frag`](surface.frag):

- `march`: up to *Layers* steps of `1/layers` of the relief depth along the
  view ray's direction across the texture, then the linear interpolation.
- `selfShadow`: half as many steps up towards the sun from the point found,
  keeping the deepest the shadow ray goes under the surface (soft edges).
- The colour and the normal-map lighting at the point found, times the
  shadow.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pattern, Relief depth, Sun height | As in the other algorithms |
| Layers | Steps of the march; 8 shows terraces, 32 is smooth at most angles |
| Self-shadowing | The march towards the sun |
| Show | Everything, or the self-shadowing alone |

## What to look for

- **Occlusion.** Orbit low over the bricks: the near edge of each brick
  hides the mortar behind it.
- **Terraces.** Drop *Layers* to 6 and orbit low: the relief turns into
  stacked slices.
- **Shadows in the joints.** *Brick wall, low sun*: the mortar fills with
  shadow from the bricks beside it.
- **The flat edge.** At the slab's edge the relief stops in a straight line
  (compare [Displacement](../displacement/README.md)).

## Limits

- No silhouettes; relief cannot rise above the polygon.
- Fixed steps can step over thin features; more layers cost more.
- The height field is assumed to vary smoothly between steps (linear
  interpolation).

## References

- Natalya Tatarchuk, "Dynamic Parallax Occlusion Mapping with Approximate
  Soft Shadows", I3D (2006).
- Zoe Brawley and Natalya Tatarchuk, "Parallax Occlusion Mapping",
  *ShaderX³* (2004).
