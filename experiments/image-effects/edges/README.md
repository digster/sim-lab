# Edge Detection

Where brightness changes, three ways, drawn as ink on paper: the Sobel
gradient, the Difference of Gaussians, and XDoG, which turns the
difference into a pen-and-ink drawing with filled shadows.

## The idea

**Sobel** (1968): estimate the brightness gradient with two 3×3 kernels,
each a difference across one axis smoothed along the other:

    Gx = [−1 0 1; −2 0 2; −1 0 1],   Gy its transpose.

Edges are where |G| is large. Cheap and thin, but it responds to every
small change, including noise.

**Difference of Gaussians** (DoG; Marr and Hildreth, 1980): blur the
picture with σ and with 1.6σ and subtract. The difference keeps a band of
detail sizes: things much smaller than σ are blurred away by both, things
much larger survive both and cancel. Edges sit where the difference
crosses zero; here, ink goes where it is clearly negative (just on the
dark side of an edge). σ chooses the scale of the edges you get.

**XDoG** (Winnemöller, Kyprianidis and Olsen, 2012): sharpen the
difference into D = (1 + p)·G_σ − p·G_1.6σ (the blurred picture plus p
times the DoG), then threshold it softly:

    T = 1 if D ≥ ε, else 1 + tanh(φ (D − ε)).

ε decides how dark a region must be to be inked, φ how soft the transition
is. With large p it gives a drawing with filled shadows, not only outlines.

## How it works

[`edges.frag`](edges.frag): Sobel on luminance; the two Gaussian blurs
computed directly (up to 25×25 reads each) for DoG and XDoG. Ink is drawn
on a cream paper colour.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | Which render |
| Method | Sobel, Difference of Gaussians, XDoG |
| Scale σ | DoG and XDoG: the size of the edges detected (pixels) |
| Threshold | Sobel: gradient for an edge; DoG: how negative the difference must be (scaled down by 100 for this method); XDoG: ε |
| Sharpen p, Softness φ | XDoG only |

## What to look for

- **Sobel against DoG**: Sobel outlines everything, finely; DoG at σ = 2.5
  draws only the larger shapes, with bolder strokes.
- **XDoG's shadows**: on the mountains, shadowed slopes fill with black
  while lit slopes stay paper; lower *Threshold* for less ink.
- **Pictures with no edges**: the clouds are mostly smooth gradients; Sobel
  finds little there, XDoG turns their dark parts into ink.

## Limits

- All three work on luminance only: edges between colours of equal
  brightness are missed.
- No hysteresis or thinning (as in Canny's detector): lines can be broken
  or doubled.

## References

- Irwin Sobel and Gary Feldman, "A 3×3 Isotropic Gradient Operator for
  Image Processing", talk at the Stanford Artificial Intelligence Project
  (1968).
- David Marr and Ellen Hildreth, "Theory of Edge Detection", Proceedings of
  the Royal Society of London B (1980).
- Holger Winnemöller, Jan Eric Kyprianidis and Sven C. Olsen, "XDoG: An
  eXtended Difference-of-Gaussians Compendium Including Advanced Image
  Stylization", Computers & Graphics (2012).
