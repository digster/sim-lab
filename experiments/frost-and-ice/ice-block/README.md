# Ice Block

A block of ice, path-traced: what makes ice look like ice and not glass.

## The idea

Ice is a clear solid like glass, with differences that show:

- **Lower index**, 1.31 against glass's 1.5: it bends light less and its
  critical angle is larger, 50°.
- **Air bubbles.** Water freezes from the outside in. The growing ice
  pushes dissolved air ahead of it, so the last part to freeze, the middle
  of an ice cube, is crowded with bubbles: cloudy. Light inside the ice
  that meets a bubble is going from ice into air, from the denser medium,
  so beyond 50° it is totally reflected: bubbles shine like silver beads.
- **Cracks**: thin sheets of air inside. A gap a few hundred nanometres
  thick is a thin film: light reflected off its two faces interferes, so
  cracks flash colours; beyond the critical angle they reflect everything.
- **Absorption**: ice absorbs a little red, so thick ice (glaciers) is
  blue.

## How it works

[`sample.frag`](sample.frag) is a buffer pass that traces one random path
per pixel per step into `accum`, and [`display.frag`](display.frag) shows
the average:

- The block is a rounded cube (a distance field), standing on slate.
- At the block's surface, a path reflects with Fresnel's probability and
  refracts otherwise.
- Inside, the nearest of three things ends each straight run: the block's
  surface, a bubble (48 spheres, most of them small and in the middle) or
  a crack (up to three discs). Absorption dims the path by the distance.
- At a bubble: reflect (Fresnel, with total internal reflection) or pass
  through the air inside, refracting in and out.
- At a crack: the reflectance of an air gap between ice faces, for red,
  green and blue (`gapReflectance`, Airy's formula with ice on both sides,
  thickness 250 to 650 nm); reflect with the mean reflectance as
  probability, the colour carried as a weight.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Bubble size | Scales every bubble; 0 is clear ice |
| Cracks | How many cracks (0 to 3) |
| Blue absorption | How strongly the ice absorbs red |
| Paths per frame | Samples per pixel per frame; 0 freezes the average |

## What to look for

- **Silver bubbles.** Bubbles look bright and metallic, not dark: that is
  total internal reflection at the ice-to-air boundary.
- **Clear and cloudy.** *Clear ice* versus *Cloudy freezer ice*: bartenders'
  clear ice is frozen slowly from one side so the air escapes.
- **Cracks.** Orbit until a crack catches the window: it turns bright, and
  where its gap is thin its colour shifts.
- **Blue depth.** *Glacier ice*: blue where the light has gone furthest.

## Limits

- Bubbles are perfect spheres in fixed places; real ones are elongated
  along the freezing direction.
- Crack colours use three wavelengths, so they are coarse.
- The slate and studio are seen without being traced further.

## References

- Stephen G. Warren, "Optical constants of ice from the ultraviolet to the
  microwave", Applied Optics (1984): ice's index and absorption.
- Victor F. Petrenko and Robert W. Whitworth, *Physics of Ice* (1999).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.).
