# Diamond

A round brilliant traced through its facets, once per wavelength of
light: brilliance, fire and scintillation, and why a diamond's angles
matter.

## The idea

**The stone.** A cut stone is a convex polyhedron, so it needs no mesh:
it is the set of points behind every facet plane, `n·p ≤ w`. A ray enters
at the last facet it crosses inwards (the largest entry distance) and,
inside, leaves at the first facet it heads out through (the smallest exit
distance). The planes come from the round brilliant's classic proportions
(Tolkowsky, 1919; see [`../shared/facets.glsl`](../shared/facets.glsl)): a
table 57% of the diameter, bezel facets at 34.5°, star and upper-girdle
facets, a 16-sided girdle, pavilion mains at 40.75° and lower-girdle
facets: 73 planes, which give a crown 16% and a pavilion 43% of the
diameter, as in real ideal-cut stones.

**The optics.** Diamond's index is 2.42, so its critical angle is only 24°.
Light entering through the crown meets the pavilion facets beyond that
angle, is totally reflected, crosses to the other side, is reflected
again, and leaves through the crown: **brilliance**. Each wavelength has
its own index (Cauchy's equation around the d-line, as in Glass'
[Dispersion](../../glass/dispersion/README.md); diamond's Abbe number of 55
gives `B ≈ 0.0135 µm²`), so each takes a slightly different path and the
light leaves split into colours: **fire**. As the stone turns, small
reflections of the spotlights flash on and off: **scintillation**.

**The light tent.** Bright above, black below, eight spotlights, and the
viewer's own head as a dark patch towards the camera: a diamond's pattern
of light and dark is largely reflections of its surroundings, the viewer
included.

## How it works

[`gem.frag`](gem.frag) builds the cut, takes the camera ray into the
turning stone's space, and for each of *Wavelengths per pixel* wavelengths
(spread over 380–720 nm, jittered per pixel) traces the stone with that
wavelength's index (`traceStone`: the front reflection plus every exit
after an internal bounce, each weighted by Fresnel), and adds the result
through the wavelength's colour. *Show: Light leaking out of the pavilion*
shows the share of the light entering each point that leaves downwards.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cut | Round brilliant or emerald cut |
| Pavilion angle | 40.75° is Tolkowsky's ideal; try 37° and 44.5° |
| Index of refraction | At 587.6 nm: diamond 2.417, cubic zirconia 2.17, glass 1.52 |
| Dispersion | Cauchy's `B`: diamond 0.0135, cubic zirconia about 0.0185, glass 0.0045 |
| Wavelengths per pixel | More is smoother fire, slower |
| Internal bounces | Light followed inside before being dropped |
| Turntable | How fast the stone turns |
| Show | The stone, or the light leaking out of the pavilion (white: all of it) |

## What to look for

Orbit to look straight down at the table (the presets are easiest to
compare there). We measured from directly above, turntable stopped, with 8
wavelengths and 8 bounces:

- **Ideal (40.75°)**: eight dark arrows on a bright stone, the pavilion
  mains reflecting the viewer's head: the pattern ideal cuts are graded on.
- **Too shallow (37°)**: a dark ring round a bright table, the girdle seen
  reflected through it (a "fish-eye"); light leaks out of the bottom
  (11% of what enters, against 6% for the ideal cut).
- **Too deep (44.5°)**: the centre turns dark (a "nail head"): mean
  brightness in the middle 0.38, against 0.42 ideal and 0.88 shallow. In
  this studio it is dark because the light coming back up there comes from
  the viewer's own direction, not because it leaks: the deep cut leaked
  least of the three (5%).
- **Fire** needs small lights: the spotlights' reflections split into
  colours, the broad tent's do not. Compare *Cubic zirconia* (more
  dispersion, less brilliance) and *Glass imitation*.

## Limits

- Facets are perfect planes and the stone has no inclusions.
- The studio's light is looked up when light leaves the stone; light that
  leaves and re-enters is not followed.
- Fire is sampled with a handful of wavelengths per pixel per frame, which
  shows as fine colour noise; it is not averaged over frames, so the
  turntable can move.

## References

- Marcel Tolkowsky, *Diamond Design* (1919).
- Thomas M. Moses et al., "A Foundation for Grading the Overall Cut
  Quality of Round Brilliant Cut Diamonds", *Gems & Gemology* (2004).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), section 9.3.
