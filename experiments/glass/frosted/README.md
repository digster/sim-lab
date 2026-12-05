# Frosted Glass

Sand-blasted, acid-etched, milky: glass whose surface is rough at a scale
too fine to see. It lets light through but scrambles its direction.

## The idea

A **microfacet model** treats a rough surface as countless tiny flat
facets, each a perfect piece of glass, tilted at random. Their normals `m`
follow a distribution around the surface normal `n`; GGX (Trowbridge-Reitz)
fits measured rough glass well, with a width `α = roughness²`.

Walter et al. (2007) extended microfacet models from reflection to
**refraction**. Light meeting the surface picks one facet; that facet
reflects a fraction `F` (Fresnel, at the facet's own angle) and refracts the
rest, bending it by Snell's law around `m` instead of `n`. Facets hidden by
others, from the arriving light or along the new direction, do not count:
Smith's masking function `G` accounts for them.

Rather than integrate over every facet, a **path tracer** follows random
paths: at each surface it draws one facet `m` from the GGX distribution,
chooses to reflect with probability `F` or to refract otherwise, and weights
the path by what that choice leaves out. Drawing `m` from `D` and choosing by
`F` cancel those two terms, leaving (Walter et al., eq. 41)

```
weight = |i·m| · G1(i, m) · G1(o, m) / (|i·n| · |m·n|)
```

Average enough paths per pixel and the noise settles into the soft picture
of frosted glass.

## How it works

[`sample.frag`](sample.frag) is a buffer pass: every step adds one path
per pixel to `accum`, and [`../shared/display.frag`](../shared/display.frag)
shows the average (see the shader runtime's
[buffers](../../../docs/shader-runtime.md#buffers-shaders-that-keep-state)).

- `sampleFacet` draws a GGX facet normal (Walter et al., eqs. 35–36).
- `smithG1` is Smith's masking term for GGX.
- `radiance` follows a path for up to *Surfaces per path* surfaces:
  traced from outside (`traceGlass`) or inside (`traceInside`, with
  Beer-Lambert absorption), a facet drawn, reflect or refract chosen by
  Fresnel, the weight applied. A path that leaves the glass returns what
  the scene shows along it.
- Paths that hit the very small, very bright key light by chance make
  "fireflies" that take thousands of samples to average out; each sample is
  clamped to 8, which removes them at the cost of a little energy in those
  highlights.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | The Rounded cube shows the effect best: flat faces, sharp blur |
| Index of refraction, Tint, Tint density | As in the other algorithms |
| Roughness | 0: clear glass; 0.1–0.3: frosted; above 0.6: milky |
| Surfaces per path | Interactions followed before a path is dropped |
| Paths per frame | Samples per pixel per frame; 0 freezes the average |

## What to look for

- **Blur depends on distance.** The floor just behind the cube stays
  fairly sharp while the far floor and the strip lights blur away: the
  spread of directions turns into a spread of positions that grows with
  distance. This is how real frosted glass behaves, and why something
  pressed against it is readable.
- **The glow at the edges.** Rough glass catches light from all around and
  sends some of it to the eye: the cube's edges and top light up.
- **Roughness 0 is clear glass.** *Clear (roughness 0)* converges to the
  [Ray-Traced Glass](../ray-traced/README.md) picture (same shape, index
  and tint), just reached by random paths instead of one deterministic
  path. Compare them side by side.
- **Noise.** Each change starts the average over. Raising *Paths per frame*
  converges faster at a lower frame rate.

## Limits

- Facets are drawn from `D`, not from the visible normals (Heitz 2018), so
  at grazing angles many samples are wasted and the noise is higher.
- The key light is found only by chance (no light sampling), which is why
  highlights need the clamp.
- One index for every colour (see [Dispersion](../dispersion/README.md)).

## References

- Bruce Walter, Stephen R. Marschner, Hongsong Li and Kenneth E. Torrance,
  "Microfacet Models for Refraction through Rough Surfaces", EGSR (2007).
- Eric Heitz, "Sampling the GGX Distribution of Visible Normals", JCGT
  (2018).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), section 9.7, "Rough Dielectric BSDF".
