# Next-Event Estimation

Path tracing as it is done in practice: at every bounce the path also aims
a shadow ray at the light, and **multiple importance sampling** blends the
two ways of finding light so each is used where it is good.

## The idea

**Next-event estimation (NEE)**: at every matte surface along the path,
estimate the direct light as Direct Lighting does (a random point on the
light, a shadow ray), then bounce on as Path Tracing does. A small light is
now found at every bounce, not only by luck.

But light can now be found twice: by the shadow ray, and by the bounce
direction hitting the light. Simply ignoring bounce hits on the light
("shadow rays only") works, but wastes the bounces that do find it, which
for large lights and glossy surfaces are the better samples.

**Multiple importance sampling** (Veach and Guibas 1995) keeps both and
weights each sample by how likely the *other* technique was to produce it.
With the power heuristic, for a direction found with density `p_a` by one
technique and `p_b` by the other:

```
w_a = p_a² / (p_a² + p_b²)
```

The weights sum to one, so nothing is counted twice, and whichever
technique was better at finding that direction gets most of the weight:
shadow rays for small lights, bounces for big ones nearby.

Light reached through the mirror can only be found by bouncing (a shadow ray
cannot aim through a reflection), so it keeps its full weight.

## How it works

[`sample.frag`](sample.frag), `radiance()`. At each matte surface:

1. **Next event**: pick a point on the light, cast a shadow ray; if visible,
   add `throughput · f · Le · cos θ / p_light` times its MIS weight.
   `p_light` is the light point's density converted to solid angle,
   `d² / (cos θ' · A)` (`lightPdf` in the shared scene).
2. **Bounce**: a cosine-weighted direction, remembering its density
   `p_bsdf = cos θ / π` and where it started.
3. When a bounce hits the light, the emission is weighted with
   `p_bsdf² / (p_bsdf² + p_light²)`; after the eye or a mirror the weight is 1.

The scene and sampling are in [`../shared/cornell.glsl`](../shared/cornell.glsl).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Samples per frame | Paths per pixel per displayed frame |
| Light size | Little effect on the noise here, unlike naive path tracing |
| Bounces | The most matte bounces in a path |
| Finding the light | Both, weighted (MIS), or shadow rays only |
| Exposure | Brightness of the display, without restarting |

## What to look for

- **Against Path Tracing** with linked cameras: the same picture, a fraction
  of the noise, at a little more cost per sample (one shadow ray per
  bounce).
- **Shadow rays only** with a big light (*Without MIS* preset): the same
  picture, slightly noisier, most at the tops of the walls next to the light
  (in a test at 60 samples per pixel, 5 to 7% more noise there and 3 to 4%
  on the floor). The gain is small here because every surface is matte:
  MIS matters most for glossy surfaces and large lights, where a bounce
  finds the light far more easily than a shadow ray aimed at random.
- **Caustics** stay noisy: they can only be found by bouncing.

## Limits

- One light here; with many, picking which light to aim at (light
  selection, light trees, ReSTIR) matters as much as aiming.
- Specular chains (the caustic) are still found only by chance.

## References

- Eric Veach and Leonidas J. Guibas, "Optimally Combining Sampling
  Techniques for Monte Carlo Rendering", SIGGRAPH (1995).
- Eric Veach, *Robust Monte Carlo Methods for Light Transport Simulation*,
  PhD thesis, Stanford (1997), chapter 9.
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.),
  section 13.4 (path tracing with light sampling and MIS).
