# Brute Force

From every point, rays in all directions, each marched one texel at a time
until it meets a light or a wall; averaged over frames until the noise
fades. The reference the other two are measured against.

## The idea

The fluence at a point is the average, over all directions, of what a ray
in that direction meets first. Estimate the average with a few rays, and
average the estimates over many frames: **Monte Carlo** integration. With
n rays in all, the error falls as 1/√n: four times the rays for half the
noise.

## How it works

[`march.frag`](march.frag), for every empty texel of the scene (half the
pane's size), each frame:

1. Send *Rays* rays, evenly spread round the circle and turned by a random
   angle each frame (so over frames they cover every direction).
2. March each ray one texel at a time; the first solid texel it reaches
   gives its light (a light's colour, or a wall's black); leaving the
   scene gives nothing.
3. Add the average to a running sum in the `light` buffer, with a count.

The image ([`../shared/accumulated.frag`](../shared/accumulated.frag))
divides the sum by the count, interpolating between texels, and draws the
lights and walls over it. Painting starts the sums over.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Rays per texel per frame | More rays: less noise per frame, slower frames |
| Brush, Light colour, Light intensity, Brush size | Painting |
| Exposure | Brightness, in stops |

## What to look for

- **The noise fades** over a few seconds (measured RMS error: 13.2 after
  one second, 7.6 after three).
- **Cost**: a ray crossing the whole scene reads hundreds of texels. Raise
  *Rays* and watch the frame rate fall.

## Limits

- Slow: every ray crawls.
- Only direct light from lights: walls absorb everything, nothing bounces.
- Half resolution, so walls and lights are a little blocky.

## References

- James T. Kajiya, "The Rendering Equation", SIGGRAPH (1986).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, *Physically Based
  Rendering* (4th ed., 2023), chapter 2 (Monte Carlo integration).
