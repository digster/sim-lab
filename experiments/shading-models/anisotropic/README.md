# Anisotropic GGX

Brushed aluminium, a spun pot base, hair, satin: surfaces with a grain.
Their tiny facets are rougher across the grain than along it, so highlights
stretch into streaks perpendicular to the grooves.

## The idea

Isotropic GGX (see [Cook-Torrance GGX](../cook-torrance/README.md)) has one
roughness. Anisotropic GGX has two: `αt` along a tangent direction `t` and
`αb` along the bitangent `b = n × t`. The distribution becomes an
elliptical lobe:

```
D(h) = 1 / (π αt αb · ((t·h / αt)² + (b·h / αb)² + (n·h)²)²)
```

with a matching Smith visibility term that measures the view and light
directions in the same stretched frame. One roughness and an `anisotropy`
value in −1…1 give the two (Kulla & Conty 2017):

```
αt = α (1 + anisotropy),   αb = α (1 − anisotropy)
```

For the studio's reflection there is no cheap exact answer. Filament's trick
is to bend the reflection normal towards the plane across the grain, in
proportion to the anisotropy, which stretches reflections the same way the
highlight stretches.

## How it works

All in [`material.frag`](material.frag):

1. **The grain.** *Around the ball*: `t` follows circles of latitude (a
   lathe-turned or spun surface). *Pole to pole*: `t` follows the meridians.
   At the poles the circles shrink to a point and the tangent is undefined,
   which shows as a small whorl, as on a real spun part.
2. **Brush marks.** Thin bands across the grain get slightly different
   roughness (`hash`), which breaks the streaks up like real brushing.
3. `distributionAniso` and `visibilityAniso` give the direct highlight;
   `environment()` around the bent normal, times the analytic environment
   BRDF, gives the studio's reflection.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Base colour | The metal's reflectance (`F0`) |
| Roughness | The average roughness |
| Anisotropy | 0: isotropic; towards ±1, rough across and smooth along the grain (or the other way round) |
| Grain direction | Around the ball, or pole to pole |
| Brush marks | How strongly bands of different roughness show |

## What to look for

- **Streaks run across the grain.** With the grain around the ball, the
  highlight stretches from pole to pole; switch the grain and it wraps
  around the equator instead.
- **Negative anisotropy** swaps the roles of `t` and `b`.
- **Compare with an isotropic metal** (*Isotropic* preset, or **Compare
  with…** Cook-Torrance at the same roughness): the same total spread,
  redistributed.

## Limits

- The bent-normal reflection is an approximation; correct anisotropic
  environment lighting needs importance-sampled or specially prefiltered
  maps.
- The tangent must be defined everywhere, which a sphere cannot do without
  a singular point (the hairy-ball theorem).

## References

- Brent Burley, "Physically-Based Shading at Disney", SIGGRAPH course notes
  (2012).
- Christopher Kulla and Alejandro Conty, "Revisiting Physically Based
  Shading at Imageworks", SIGGRAPH course notes (2017).
- Eric Heitz, "Understanding the Masking-Shadowing Function in
  Microfacet-Based BRDFs", JCGT (2014): anisotropic Smith.
- [Filament's documentation](https://google.github.io/filament/Filament.html), section 4.8 (anisotropic model).
