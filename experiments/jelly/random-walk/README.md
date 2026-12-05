# Random Walk

The reference: a volumetric path tracer. Follow random paths of light
through the jelly, scattering as often as they happen to, and average them.

## The idea

A photon inside a medium flies in a straight line until it meets a
particle; the chance of meeting one per unit of distance is the extinction
`σt`, so flight lengths are exponentially distributed,
`s = −ln(1 − ξ) / σt`. There it is absorbed (with probability `σa/σt`) or
scattered into a new direction drawn from the phase function. A path tracer
follows such random walks backwards from the eye:

1. At the surface, reflect with Fresnel's probability, or refract in.
2. Fly a random distance. If it ends inside the jelly, scatter: weight the
   path by the scattering albedo, ask the key light directly (**next-event
   estimation**: the key light's contribution through the jelly along the
   straight line towards it, times the phase function), then pick a new
   direction from the phase function and repeat.
3. If the flight reaches the surface first, reflect back in (Fresnel) or
   refract out and add what the scene shows that way.

Averaged over many paths per pixel this converges to the correct answer for
the medium as modelled, every order of scattering included: that is why
milky materials, where light scatters many times, come out right here and
not in [Single Scattering](../single-scattering/README.md).

**Colour** makes it harder: red, green and blue are absorbed at different
rates, so one flight length cannot be ideal for all three. Each path picks
a channel, samples its flights with that channel's `σt`, and weights every
step by the true probability over the average probability of the three
(the balance heuristic, or "spectral MIS", Wilkie et al. 2014), which keeps
the weights bounded.

## How it works

[`sample.frag`](sample.frag) is a buffer pass: every step adds paths to
`accum` and [`../shared/display.frag`](../shared/display.frag) shows the
average (see the shader runtime's
[buffers](../../../docs/shader-runtime.md#buffers-shaders-that-keep-state)).

- `radiance` is the walk above; `sampleHG` draws Henyey-Greenstein
  directions; `phaseHG`, the coefficients and the tracers are in
  [`../shared/scene.glsl`](../shared/scene.glsl).
- A flight shorter than the distance field's value at the current point
  (the distance to the nearest surface) cannot reach the surface, so the
  costly trace to the surface is skipped; in cloudy jelly most flights are
  that short.
- After eight scatterings, **Russian roulette** ends dim paths at random and
  boosts the survivors, which keeps long walks affordable without bias. At
  most 256 events per path.
- The key light's disc is left out of what a path sees when it leaves, once
  the path has asked the key light directly, so it is not counted twice.
- While the jelly wobbles, each pixel starts over with every sample (an
  average over time would smear the motion); once the spring is still,
  samples accumulate.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape, Colour, Colour density, Cloudiness | As in Single Scattering |
| Anisotropy (g) | The phase function's forward bias |
| Paths per frame | Samples per pixel per frame; 0 freezes the average |

## What to look for

- **Milk pudding and wax.** Soft, bright and evenly lit inside, with the
  colour slightly deeper in the shadowed parts, as real milk desserts and
  candles look. Compare with Single Scattering.
- **Strawberry** looks much like Single Scattering: in clear jelly most
  light scatters at most once, so the cheaper model is nearly right there.
- **Convergence.** Cloudy presets take longer per frame: paths scatter
  many times.

## Limits

- Light from the key is not refracted where it enters (it travels straight
  to the surface).
- Fresnel reflection is drawn at random, not split; the key light's
  surface highlight therefore also converges with the rest.
- Each sample is clamped to 20 to keep rare bright paths from leaving
  speckles.

## References

- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), chapter 14, "Light Transport II: Volume Rendering".
- Alexander Wilkie et al., "Hero Wavelength Spectral Sampling", EGSR
  (2014).
- Julian Fong, Magnus Wrenninge, Christopher Kulla and Ralf Habel,
  "Production Volume Rendering", SIGGRAPH course (2017).
- Matt Jen-Yuan Chiang, Peter Kutz and Brent Burley, "Practical and
  Controllable Subsurface Scattering for Production Path Tracing",
  SIGGRAPH Talks (2016): random-walk subsurface scattering in production.
