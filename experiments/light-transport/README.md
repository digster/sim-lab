# Light Transport

How much light reaches the eye from each point of a scene, counting every
way it could have bounced to get there. Three renderers of the same Cornell
box, each a stateful shader that adds a few random light paths per pixel
every frame and shows the running average.

## The problem

The **rendering equation** (Kajiya 1986) says the light leaving a point
`x` towards `ω` is what it emits plus all the light arriving from every
direction, reflected towards `ω` by the surface's BRDF:

```
L(x, ω) = Le(x, ω) + ∫ f(x, ω', ω) · L(x', −ω') · cos θ' dω'
```

The light arriving from each direction is itself the light leaving another
point `x'`, so the integral is recursive and has no closed form in all but
trivial scenes. **Monte Carlo** methods estimate it with random samples:
the average of `f · L · cos θ / p` over directions drawn with density `p`
converges to the integral, with noise that shrinks like `1/√N` in the
number of samples `N`. The art is choosing `p` so the noise is small.

## The algorithms

All three share [`shared/cornell.glsl`](shared/cornell.glsl) (the box, two
spheres, a square light, random numbers and sampling) and
[`shared/display.frag`](shared/display.frag) (sum ÷ count, tone-mapped).
Each algorithm's `sample.frag` is a buffer pass that adds one path per
pixel per step to the buffer `accum`; *Samples per frame* sets the steps.

| Algorithm | What it counts | Light found by | Noise | Missing |
|-----------|----------------|----------------|-------|---------|
| [Direct Lighting](direct-lighting/README.md) | Light straight from the lamp (and via mirrors) | Shadow rays to random points on the light | Low | All bounced light: the ceiling is black |
| [Path Tracing](path-tracing/README.md) | Everything | Random bounces that happen to hit the light | High, worse for small lights | Nothing (unbiased) |
| [Next-Event Estimation](next-event-estimation/README.md) | Everything | Shadow rays *and* bounces, weighted (MIS) | Low | Nothing (unbiased) |

## What to look for

- **Same scene, different noise.** Compare Path Tracing with Next-Event
  Estimation (**Compare with…**, cameras linked): both converge to the same
  picture; after the same number of frames one is grainy, the other nearly
  clean.
- **Indirect light.** Direct Lighting's ceiling is black and its shadows
  are dark; the path tracers light the ceiling with light bounced off the
  floor, and the white sphere picks up red and green from the walls
  (colour bleeding).
- **Light size.** Shrink the light: naive path tracing gets much noisier
  (fewer random bounces hit it), next-event estimation barely changes.
  Grow it: the difference shrinks.
- **Caustics.** Light reflected by the mirror sphere onto the floor shows
  as a bright patch, found only by bouncing: it stays noisy everywhere.
- **Each change starts over.** Moving the camera or changing the light or
  bounces clears the sums (`reset_on`); exposure does not.

## Further reading

- James T. Kajiya, "The Rendering Equation", SIGGRAPH (1986).
- Eric Veach, *Robust Monte Carlo Methods for Light Transport Simulation*,
  PhD thesis, Stanford (1997): multiple importance sampling.
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.),
  chapters 2, 13 and 14.
- Peter Shirley, [*Ray Tracing in One Weekend*](https://raytracing.github.io/) series.
