# Path Tracing

The rendering equation solved by brute force (Kajiya 1986): follow light
backwards from the eye, bouncing from surface to surface in random
directions, and count the light's emission whenever a path happens to hit
it.

## The idea

At each surface the rendering equation needs the light arriving from every
direction. A path tracer takes **one** random direction, follows it to the
next surface, and recurses. Along the path it carries a *throughput*: the
product of `f · cos θ / p` at every bounce. When the path reaches the light,
the light's emission times the throughput is one sample of the pixel.

For a matte surface, directions are drawn with density `p = cos θ / π`
(cosine-weighted), so `f · cos θ / p = albedo`: the throughput is just
multiplied by the albedo at each bounce.

**Russian roulette** ends paths without bias: after three bounces a path
continues with probability `q` (its brightest throughput channel, at most
0.95), and survivors are divided by `q`, so on average nothing changes.

## How it works

[`sample.frag`](sample.frag), `radiance()`: intersect, then

- the light: add `throughput × Le` and stop;
- the mirror: reflect, multiply by its albedo;
- a matte surface: multiply by the albedo, bounce in a cosine-weighted
  direction (`sampleCosine`), and after three bounces play Russian
  roulette.

Each step adds one path per pixel to `accum`. The scene and sampling are in
[`../shared/cornell.glsl`](../shared/cornell.glsl).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Samples per frame | Paths per pixel per displayed frame |
| Light size | A small light is hard to hit by chance: much more noise |
| Bounces | The most matte bounces in a path; 1 is direct lighting |
| Exposure | Brightness of the display, without restarting |

## What to look for

- **Everything appears**: the lit ceiling, colour bleeding from the walls,
  the caustic under the mirror sphere. Nothing is approximated.
- **Noise.** Most paths wander off without hitting the light; the few that
  do carry all the light. Noise falls like `1/√N`: four times the samples
  for half the noise.
- **Small light** (preset): the picture stays speckled for a long time.
  **Big light**: much quicker.
- **Bounces.** 1 gives direct lighting only, from paths that hit the light
  after one bounce; 2 lights the ceiling; beyond 5 little changes.

## Limits

- Converges slowly for small lights and not at all for point lights (a
  random direction never hits a point). Next-Event Estimation fixes that.
- Caustics stay noisy in every unidirectional path tracer; bidirectional
  methods and photon mapping handle them better.

## References

- James T. Kajiya, "The Rendering Equation", SIGGRAPH (1986).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.),
  chapter 13 (Light Transport I: Surface Reflection).
