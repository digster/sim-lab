# Direct Lighting

Only light that comes straight from the lamp, as most real-time renderers
compute it. Soft shadows from the square light emerge as samples add up,
but nothing is lit by light bounced off another surface.

## The idea

At the first matte surface the eye sees, the light arriving directly from
the lamp is an integral over the lamp's area:

```
L = ∫ f · Le · cos θ · cos θ' / d² · V dA
```

with `f = albedo / π` (a matte surface), `θ` the angle at the surface, `θ'`
at the light, `d` the distance, and `V` = 1 if the point on the light is
visible, 0 if something is in the way. One sample: pick a random point on
the light (density `1/A`), cast a **shadow ray** to it, and if it is
visible the estimate is the integrand times `A`. Averaging many samples
gives a soft shadow: points that see part of the light are partly lit.

Mirrors are followed exactly (a mirror reflects one direction), so the
mirror sphere shows the lit room.

## How it works

[`sample.frag`](sample.frag) has `radiance()`: follow mirror reflections to
a matte surface or the light, then one light sample with a shadow ray. Each
step, `main()` adds one jittered sample per pixel to the buffer `accum`
(the sum in `rgb`, the count in `a`). The scene, the random numbers
(`pcg` hash, seeded per pixel and step), `sampleLightPoint` and `visible`
are in [`../shared/cornell.glsl`](../shared/cornell.glsl);
[`../shared/display.frag`](../shared/display.frag) shows the average.

The manifest sets `steps = "samples"` (the *Samples per frame* parameter)
and `reset_on = ["camera", "lightSize"]`: moving the camera or resizing the
light starts the sums over.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Samples per frame | Steps (one sample per pixel each) per displayed frame; 0 pauses |
| Light size | Side of the square light; its total power stays the same |
| Exposure | Brightness of the display, without restarting |

## What to look for

- **The black ceiling.** Nothing lights it directly; in reality the floor
  and walls would. Compare with Next-Event Estimation.
- **Soft shadows.** Grow the light: wider penumbras. Shrink it: sharper,
  and a little noisier (each sample sees all or nothing of a small light).
- **Low noise.** Every sample aims at the light, so the estimate is good
  after a few dozen samples.

## Limits

- Biased (wrong on average) as a picture of reality: all indirect light is
  missing. Real-time renderers add it with ambient terms, light probes or
  screen-space tricks.
- Caustics (light focused by the mirror) are missing too.

## References

- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.),
  section 12.2 (area lights) and 13.4 (direct lighting).
- Peter Shirley, Changyaw Wang and Kurt Zimmerman, "Monte Carlo Techniques
  for Direct Lighting Calculations", *ACM Transactions on Graphics* (1996).
