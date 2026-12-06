# Lyapunov Fractal

The logistic map with its parameter switching between two values, a and b,
in a fixed pattern. Each pixel is one pair (a, b), coloured by its Lyapunov
exponent: gold where the orbit settles into a cycle (bright lines where it
is superstable), dark blue where it is chaotic. The boundary between them
is a fractal of swallows' tails and needles. Drag to pan, scroll to zoom.

## The idea

Mario Markus (1990) asked what happens to the logistic map
x → r x (1 − x) when r is not fixed but follows a periodic sequence, say
a, b, a, b, … ("AB"), or a, a, b, a, b, … ("AABAB"). For each pair (a, b),
iterate and compute the Lyapunov exponent

    λ = (1/N) Σ log |rₙ (1 − 2 xₙ)|

(the average log of the map's slope along the orbit). λ < 0: errors shrink,
the orbit settles into a stable cycle. λ > 0: chaos. Plotted over the
(a, b) plane, the two regions interlock in shapes that repeat at every
scale.

## How it works

[`lyapunov.frag`](lyapunov.frag): the pixel's plane point is (a, b); the
sequence is a bit mask (bit i set: the i-th letter is B) and a length.
Iterate from x = 0.5: *Iterations before measuring* to settle, then
*Iterations* adding up log |r (1 − 2x)|. Stable pixels: brown to gold as
λ falls (1 − e^(0.7λ)); chaotic ones: dark blue fading to black as λ grows.
Outside 0 < a, b ≤ 4 the map runs off to infinity: background.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sequence | AB, AABAB, BBBBBBAAAAAA ("Zircon City"), ABBAB |
| Iterations | How long λ is averaged: more, sharper boundaries |
| Iterations before measuring | Let the orbit forget its start |

## What to look for

- **Swallows' tails.** In AB, the stable region reaches into the chaotic
  corner (both a and b above about 3.57) in pointed tails, each edged by
  thinner copies.
- **Superstable lines.** The bright gold lines are pairs (a, b) whose
  cycle passes through x = 0.5, the map's peak, where the slope is zero and
  λ is −∞.
- **Zircon City** (BBBBBBAAAAAA): zoom to around a ≈ 3.7, b ≈ 3.0 for the
  view Markus named.
- **Few iterations (40)**: λ has not settled, and the boundaries blur and
  shift; the image is an average over too short a run.

## Limits

- λ is estimated from a finite run, so pixels near the boundary (λ ≈ 0)
  are uncertain.
- 32-bit floats: zooming in below about 10⁻⁴ turns blocky.

## References

- Mario Markus and Benno Hess, "Lyapunov exponents of the logistic map with
  periodic forcing", Computers & Graphics 13 (1989).
- Mario Markus, "Chaos in maps with continuous and discontinuous maxima",
  Computers in Physics 4 (1990).
- A. K. Dewdney, "Leaping into Lyapunov space", Computer Recreations,
  Scientific American (September 1991).
