# Multi-Scale Turing Patterns

Turing's activator-inhibitor idea run at several sizes at once (Jonathan
McCabe, 2010). Random noise organises into nested structure: large flowing
regions, filled with smaller cells, filled with smaller ones still. A
Python program with NumPy; click and drag to push the pattern.

## The idea

A classic Turing pattern compares, at each point, a near average (the
*activator*) with a wider average (the *inhibitor*). If the near one is
larger, the point is "locally high" and grows; otherwise it shrinks. That
alone gives spots or stripes of one size.

McCabe's trick: do the comparison at several scales, with activator radii
`r` and inhibitor radii `2r`. For each point, each scale proposes a move
(up if activator > inhibitor, down otherwise). The point follows the scale
whose activator and inhibitor **disagree least**, the one it is most
settled in, by a small step:

```
for each scale i:  variation_i = |blur(A, r_i) − blur(A, 2 r_i)|
A += step_i · sign(blur(A, r_i) − blur(A, 2 r_i))   for the i with least variation
A ← rescale to −1..1
```

Large scales settle first and lay out the big shapes; small scales fill in
detail where the large ones are already settled. The colour shows which
scale is in charge at each point.

## How it works

Everything is in [`main.py`](main.py):

1. **Blurs in frequency space.** Gaussian blurs of every radius are
   precomputed as multipliers of the 2D FFT (`gaussian_filters`). Each step
   does one forward FFT of the pattern and one inverse per scale, so
   seven scales cost eight FFTs, whatever the radii. The patch is periodic,
   so the pattern tiles.
2. **The step**: for each scale, activator and inhibitor, then the
   per-pixel choice of the least-varying scale (`np.where`), then the move
   and the rescale to −1..1.
3. **Symmetry** (optional): the pattern is averaged with its mirror images
   every step, which makes kaleidoscopes.
4. **Colour**: each pixel's colour drifts towards its scale's colour in the
   palette, shaded by the value. Frames go to the app through the frame
   file (`lab.frames`, output `frames`).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scales | How many scales are used, from the largest down |
| Step size | How fast the pattern changes |
| Symmetry | None, mirror, or four-fold |
| Palette | Colours per scale |

## What to look for

- **Coarse to fine.** Just after a restart the big shapes appear first;
  detail follows.
- **Scales**: with 2 or 3 the pattern is simple blobs; with 6 or 7 it is
  intricate. Each extra scale adds a level of detail inside the last.
- **It never quite settles**: scales compete at boundaries, which keeps
  the pattern slowly flowing.

## Limits

- About 20 frames a second for a 640×400 patch on one CPU core; a GPU
  version would run at full resolution.
- Rescaling to −1..1 every step is a global operation: the pattern is not
  purely local, which is part of why it keeps moving.

## References

- Jonathan McCabe, "Cyclic Symmetric Multi-Scale Turing Patterns",
  Bridges (2010).
- Jason Rampe, [*Multi-Scale Turing Patterns*](https://softologyblog.wordpress.com/2011/07/05/multi-scale-turing-patterns/) (Softology blog, 2011).
- Alan Turing, "The Chemical Basis of Morphogenesis" (1952).
