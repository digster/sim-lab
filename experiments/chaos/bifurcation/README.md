# Bifurcation Diagram

The logistic map x → r x (1 − x), one value of r per column: where its
orbit spends its time. A single value, then two, four, eight, ever faster,
then chaos, with windows of order inside it. Along the bottom, each
column's Lyapunov exponent: blue where orbits settle, red where they are
chaotic. Drag to pan, scroll to zoom: the same pattern repeats at every
scale.

## The idea

The logistic map is a population model in one line: next year's population
x' = r x (1 − x), growing at rate r but held back as it nears the limit 1.
Iterate it from almost any start and see where it ends up:

- r < 3: one value, a fixed point;
- at r = 3 it splits into a cycle of two, at 1 + √6 ≈ 3.449 into four, then
  eight, sixteen, … (period doubling), each split coming sooner, until
  r ≈ 3.5699, past which the orbit is chaotic for most r;
- inside the chaos are windows of order, the largest a cycle of three near
  r = 3.83, which itself doubles again into chaos.

The intervals between doublings shrink by a factor approaching
**Feigenbaum's δ = 4.6692…**, and not only for this map: for every smooth map
with a single hump (choose *Sine*: the doublings come at other r, with the
same ratios).

**The Lyapunov exponent** λ = (1/N) Σ log |f'(xₙ)| along the orbit measures
how a small error grows per step: negative inside the stable cycles (most
negative where the cycle is "superstable", through the hump's top), zero
exactly at the doublings, positive in the chaos (ln 2 ≈ 0.69 at r = 4).

## How it works

- [`orbits.frag`](orbits.frag), an accumulating buffer: every pixel's
  column gives r, its row a band of x. Each step, from a fresh random start,
  200 iterations to settle and 200 more, counting those that land in the
  pixel's band and summing log |f'(x)|. The sums add up step after step,
  so the picture sharpens as it runs; panning or zooming starts it over.
- [`main.frag`](main.frag): brightness 1 − e^(−v · exposure), where v is the
  share of the orbit's time spent in the pixel, scaled so that an even
  spread over the pane reads 1. The strip along the bottom (22% of the
  pane) plots λ from −3 to +1, filled from zero.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Map | Logistic r x (1 − x), or sine (r/4) sin(π x) |
| Exposure | How bright a given density is |

## What to look for

- **The cascade.** Zoom towards r ≈ 3.57: each fork splits again, sooner
  each time, and each little copy of the diagram near the top looks like
  the whole.
- **Windows of order.** The period-3 window near 3.83 is a bright band of
  three lines in the grey; the strip below dips blue there.
- **λ and the forks.** The strip touches zero exactly where the diagram
  forks, plunges at the superstable points between forks, and turns red
  where the grey of chaos begins.
- **Beyond r = 4** orbits leave [0, 1] and run off to −∞: nothing is drawn.

## Limits

- 200 settling iterations are not enough right at a fork, where orbits
  approach their cycle very slowly: the lines blur near each bifurcation.
- 32-bit floats: zooming in below about 10⁻⁴ turns blocky.

## References

- Robert M. May, "Simple mathematical models with very complicated
  dynamics", Nature 261 (1976).
- Mitchell J. Feigenbaum, "Quantitative universality for a class of
  nonlinear transformations", Journal of Statistical Physics 19 (1978).
- Tien-Yien Li and James A. Yorke, "Period three implies chaos", The
  American Mathematical Monthly 82 (1975).
- Steven H. Strogatz, *Nonlinear Dynamics and Chaos*, second edition
  (2015), chapter 10.
