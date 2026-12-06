# Bilateral Filter

A blur that does not cross edges (Tomasi and Manduchi, 1998). Smooth
regions flatten while edges stay sharp; applied strongly, a photograph
turns into a cartoon.

## The idea

A Gaussian blur replaces each pixel by a weighted average of its
neighbours, the weight falling off with distance:
w = exp(−|Δx|² / 2σs²). Edges blur because pixels from the other side of
an edge count as much as those on this side.

The bilateral filter multiplies each weight by a second Gaussian, of how
different the neighbour's colour is from the centre pixel's:

    w = exp(−|Δx|² / 2σs²) · exp(−|ΔI|² / 2σr²)

Within a smooth region colours are alike, so the second factor is near 1
and the filter blurs. Across an edge the other side's colours are far off,
the second factor is near 0, and those pixels barely count: the edge stays.

## How it works

[`bilateral.frag`](bilateral.frag): for each pixel, every neighbour within
2σs (up to 16 pixels), weighted as above, normalised by the sum of the
weights. Direct and slow: (4σs + 1)² reads per pixel. (Fast versions use a
bilateral grid or separable approximations.)

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | Which render |
| Spatial σ | How far the average reaches (pixels) |
| Range σ | How different a colour may be and still count. Large: a plain Gaussian blur; small: almost nothing changes |

## What to look for

- **Slopes against ridges**: on the mountains, the soft shading on each
  slope flattens; the ridge lines between slopes stay crisp.
- **Range σ**: slide it up and the filter becomes an ordinary blur; down,
  and only nearly flat areas are touched.

## Limits

- Not truly edge-aware: a soft edge (a gradient) is blurred like anything
  else.
- Cost grows with σs²; very large radii need a faster method.
- Repeated application gives stronger cartoons; here it is one pass.

## References

- Carlo Tomasi and Roberto Manduchi, "Bilateral Filtering for Gray and
  Color Images", ICCV (1998).
- Sylvain Paris, Pierre Kornprobst, Jack Tumblin and Frédo Durand,
  "Bilateral Filtering: Theory and Applications", Foundations and Trends in
  Computer Graphics and Vision (2009).
