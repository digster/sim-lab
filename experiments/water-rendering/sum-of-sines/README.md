# Sum of Sines

The simplest wave model: the water's height at any point is a sum of sine
waves, each travelling in its own direction. Drawn by ray-marching the height
field in a full-screen WGSL shader.

## The idea

One travelling wave is a sine of distance along its direction minus time:

```
h(p, t) = A · sin(k · (d · p − c · t))
```

with amplitude `A`, wave number `k = 2π / wavelength`, direction `d` and speed
`c`. A sea is many of these added together. In deep water, longer waves move
faster: `c = √(g / k)`. That one relation (dispersion) is what makes the
surface look alive instead of sliding as one piece.

## How it works

Everything is in [`waves.wgsl`](waves.wgsl).

1. **The surface** (`surface`): `waves` octaves of sine waves. Each octave is
   shorter (×0.71) and weaker (×0.72) than the one before, and its direction
   turns by the golden angle (2.39996 rad), which spreads directions evenly
   without repeating. The function returns the height and its slope
   (`dh/dx`, `dh/dz`); the slope comes from the derivative of each sine, so
   no extra samples are needed for the normal.
2. **Finding the surface** (`fs_main`): a ray from the camera through each
   pixel starts at the top of the wave envelope (`2 × amplitude`) and steps
   forward by a fraction of its height above the surface until it is within
   a small distance of it. This is ray-marching a height field: no mesh at
   all.
3. **Shading:** the normal is `(−dh/dx, 1, −dh/dz)`. Schlick's Fresnel term
   blends the deep colour (plus a little scattered light on high points) with
   the sky reflected in that normal. Distant water fades into the horizon
   haze, and a simple tone curve makes the result display-ready.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Amplitude | Height of the longest wave; the others scale with it |
| Wavelength | Length of the longest wave in metres |
| Time scale | Speeds time up or down (the waves' relative speeds stay physical) |
| Waves | Number of octaves summed; more gives finer detail and costs more |
| Deep colour | The colour of light coming up from the water body |

Drag in the output to orbit the camera, scroll to zoom.

## What to look for

- The crests are as round as the troughs: a sine is symmetric. Compare with
  [Gerstner Waves](../gerstner-waves/README.md), whose crests pinch.
- Fewer waves make obvious, regular patterns; around eight start to read as a
  sea.
- Near the horizon the surface becomes a mirror of the sky (Fresnel).

## Limits

- No sharp crests, no foam.
- Ray-marching costs grow with the number of waves and with grazing views;
  very low camera angles can miss thin crests.
- The wave directions are fixed by the golden angle rather than by a wind.

## References

- Mark Finch, "Effective Water Simulation from Physical Models", *GPU Gems*,
  chapter 1 (2004), section 1.2.
- Inigo Quilez's articles on ray-marching height fields (iquilezles.org).
