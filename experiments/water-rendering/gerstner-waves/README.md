# Gerstner Waves

Trochoidal (Gerstner) waves displacing a grid mesh. Points on the surface move
in circles as a wave passes, so crests sharpen and troughs flatten, which is
why most game water starts from this model.

## The idea

In a real deep-water wave, the water itself barely travels: each particle
moves in a small circle. Franz Gerstner's 1802 solution describes exactly
that. Instead of only raising a point (`y = A·sin(f)`) as a sine wave does, a
Gerstner wave also moves it horizontally, towards the crest:

```
x' = x + Q·A·d.x·cos(f)
y' =     A·sin(f)
z' = z + Q·A·d.y·cos(f)        with f = k·(d·p) − ω·t
```

`Q` is the steepness. With `Q = 0` this is a plain sine wave; as `Q` grows,
points crowd together at the crests (sharp) and spread out in the troughs
(broad). When `Q·k·A` reaches 1 the circle is as large as it can be without
the surface looping over itself.

## How it works

- [`water.vert`](water.vert): Sim Lab draws a 400 × 400 grid; the vertex
  shader displaces each point by the sum of 7 Gerstner waves (shorter ×0.74,
  weaker ×0.68 and turned by the golden angle each time), with deep-water
  speed `c = √(g/k)`. The `steepness` parameter is shared out across the
  waves (`q = steepness / (k·A·waves)`) so their sum stays below the fold-over
  limit. The normal is accumulated analytically per wave (GPU Gems, equation
  12), and so is a *crest* value: how pinched the surface is at that point.
- [`water.frag`](water.frag): Fresnel-weighted sky reflection, a sun glint,
  light passing through the thin tops of waves (a green-blue tint on the
  side facing away from the sun), foam where the crest value is high, and
  distance haze.
- [`sky.frag`](sky.frag): a background stage drawn behind the mesh, using the
  same sky model the water reflects, so the horizon meets the haze without a
  seam.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Steepness | `Q`: 0 gives sine waves, 1 the sharpest crests before folding |
| Wavelength | Length of the longest wave in metres; amplitude follows it |
| Time scale | Speeds time up or down |
| Sun height | Elevation of the sun in degrees: moves the glint and the light through crests |
| Deep colour | Colour of the water body |
| Crest foam | Foam where crests pinch |

Drag to orbit the camera, scroll to zoom.

## What to look for

- Set steepness to 0 and then raise it: the same waves go from rounded to
  pinched. Compare with [Sum of Sines](../sum-of-sines/README.md) side by side.
- At high steepness the foam appears exactly on the sharpest crests.
- With a low sun, the crests facing away from it glow green-blue.

## Limits

- The grid is finite: far away the mesh ends and the background takes over.
- Hand-picked waves repeat their pattern; a spectrum (see
  [FFT Ocean](../fft-ocean/README.md)) gives more natural variety.
- Many large steep waves can still overlap enough to loop the surface.

## References

- Mark Finch, "Effective Water Simulation from Physical Models", *GPU Gems*,
  chapter 1 (2004), sections 1.2.3 and 1.4.
- Jerry Tessendorf, "Simulating Ocean Water" (2001), section 4 (Gerstner
  waves).
