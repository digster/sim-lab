# Kuwahara Filter

Smoothing that keeps edges by choosing, around each pixel, the
neighbourhood that varies least: the classic filter's four squares
(Kuwahara et al., 1976), or the generalised filter's eight soft sectors
(Papari, Petkov and Campisi, 2007), which paints brush-like strokes.

## The idea

**Classic.** Around each pixel, take four square regions that overlap at
the pixel: above-left, above-right, below-left, below-right. Work out each
region's mean colour and variance, and output the mean of the region with
the smallest variance. Near an edge, at least one region lies wholly on
the pixel's side of it and varies little; its mean is used, so the edge is
not smeared. In flat areas everything is averaged.

**Generalised.** The square regions leave blocky artefacts. Papari et al.
use eight sectors of a disk instead, each weighted smoothly (a Gaussian
falling off with distance, times a smooth bump around the sector's
direction), and instead of picking one sector, blend all of them:

    output = Σ mₖ αₖ / Σ αₖ,   αₖ = 1 / (1 + σₖ^q)

with mₖ and σₖ the sector's mean and standard deviation (the square root
of the variances summed over channels, in 0–255 units). Calm sectors
dominate; the sharpness q sets how strongly. (A first version raised the
variance itself, between 0 and 1, to the power q: every sector then
counted almost equally and the filter was a plain blur.)

## How it works

[`kuwahara.frag`](kuwahara.frag): `classic` reads each of its four
squares; `generalised` reads every pixel within the radius once and adds it
to the two sectors whose 45° reach it falls in (sectors are 45° apart, so
there are always exactly two). Updating all eight sectors for every pixel
ran at 20 frames a second on a 1283×884 pane; updating only the two runs at
60, with the same picture.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | Which render |
| Variant | Classic (four squares) or generalised (eight sectors) |
| Radius | Region size (pixels): larger, coarser strokes |
| Sharpness q | Generalised only: how much the calmest sectors dominate |

## What to look for

- **Blocks against strokes**: switch *Variant* at a large radius: the
  classic filter's square patches, the generalised filter's smoother,
  curved patches that follow the shapes.
- **Edges survive**: the ridges of the mountains and the cloud outlines
  stay crisp while their interiors flatten into patches.

## Limits

- Both variants are isotropic: patches do not stretch along edges. The
  anisotropic Kuwahara filter (Kyprianidis, Kang and Döllner, 2009)
  orients them along the local structure for a more painterly look.
- Cost grows with the radius squared.

## References

- M. Kuwahara, K. Hachimura, S. Eiho and M. Kinoshita, "Processing of
  RI-Angiocardiographic Images", in *Digital Processing of Biomedical
  Images* (1976).
- Giuseppe Papari, Nicolai Petkov and Patrizio Campisi, "Artistic Edge and
  Corner Enhancing Smoothing", IEEE Transactions on Image Processing
  (2007).
- Jan Eric Kyprianidis, Henry Kang and Jürgen Döllner, "Image and Video
  Abstraction by Anisotropic Kuwahara Filtering", Computer Graphics Forum
  (2009).
