# Mandelbulb

A three-dimensional fractal in the spirit of the Mandelbrot set, drawn by
ray marching against its distance estimate. Drag to orbit, scroll to zoom.

## The idea

There is no 3D number system with a multiplication as well-behaved as the
complex numbers', so "z² + c in 3D" needs a definition. Daniel White and
Paul Nylander (2009) used spherical coordinates: to raise a point to the
power n, raise its distance from the origin to n and multiply both of its
angles by n.

```
r = |z|,  θ = acos(z_z / r),  φ = atan(z_y, z_x)
z^n = r^n · (sin(nθ)·cos(nφ), sin(nθ)·sin(nφ), cos(nθ))
```

A point `c` belongs to the Mandelbulb if `z → z^n + c` from `z = c` stays
bounded. Power 8 gives the best-known shape; 2 gives a smooth, lumpy one.

**Finding the surface.** There is no equation of the surface to intersect
with a ray. Instead, the same running derivative used for the Mandelbrot
set's distance estimate gives, at any point, a distance `d` the set is
guaranteed not to reach:

```
dr' = n·rⁿ⁻¹·dr + 1,      d ≈ ½ · r · ln r / dr
```

**Sphere tracing** (Hart, 1996) steps along the ray by `d` each time: it
can never step through the surface, and it slows down as it approaches.
The march stops when `d` is smaller than about half a pixel at that
distance.

## How it works

Everything is in [`mandelbulb.frag`](mandelbulb.frag).

1. `main()` builds a ray from the orbit camera (`inverseViewProjection`,
   `cameraPosition`), clips it to a bounding sphere of radius 1.25, and
   marches with `distanceEstimate` until a hit, the far side of the
   sphere, or 220 steps.
2. `distanceEstimate()` runs the spherical power iteration (with the bulb's
   axis turned upright) and returns the distance and an **orbit trap**, the
   orbit's smallest `|z|²`, which colours the surface by structure.
3. Shading: the normal from four samples of the distance field on a
   tetrahedron (`normalAt`); diffuse light with a soft shadow, estimated by
   how closely a ray towards the light passes the set (`softShadow`); the
   number of march steps as ambient occlusion (crevices need many); a
   specular highlight and a cool rim light. Lighting runs in linear light
   and is tone-mapped at the end.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Power | n in z^n + c: 8 is the classic shape; 2 is smooth |
| Animate the power | Drifts the power between 3 and 11 |
| Iterations | More reveals finer structure (and costs time) |
| Detail | Scales the hit threshold: higher finds smaller features |
| Soft shadows | The shadow ray; off is faster |
| Colour | The surface colour; deep crevices turn a cool blue |

## What to look for

- **Power 8 versus 2** (presets): the number of lobes around the equator
  follows the power.
- **Steps as occlusion.** Crevices look dark because the march needed many
  small steps there, not because light was traced into them.
- **Detail.** Raise *Detail* and *Iterations* while zoomed in: more of the
  surface's finer bulbs appear, at a higher cost per pixel.

## Limits

- The spherical power is not a true multiplication, so the Mandelbulb has
  "whipped cream" regions of smeared detail rather than exact
  self-similarity.
- The distance estimate is approximate; at low iteration counts the march
  can overshoot thin features. Halving the step (`t += d * 0.5`) trades
  speed for safety.
- Cost grows with iterations × steps × (1 + shadow steps) per pixel.

## References

- Daniel White, "The Unravelling of the Real 3D Mandelbulb" (2009);
  Paul Nylander's power-8 formula.
- John C. Hart, "Sphere Tracing: A Geometric Method for the Antialiased Ray
  Tracing of Implicit Surfaces", *The Visual Computer* (1996).
- Inigo Quilez, [Mandelbulb](https://iquilezles.org/articles/mandelbulb/)
  and [soft shadows](https://iquilezles.org/articles/rmshadows/).
