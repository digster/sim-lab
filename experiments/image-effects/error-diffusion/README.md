# Error Diffusion

Dithering that passes each pixel's rounding error on to the pixels not yet
done: Floyd-Steinberg (1976) and its relatives. Sequential by nature, so in
Python, vectorised along wavefronts of pixels that can be done together.

## The idea

Round a pixel to the nearest available level and it is off by an error e.
Instead of losing it, **diffuse** it: add shares of e to neighbours that
have not been rounded yet, so they make up for it. Over any small area the
average comes out right, without a repeating pattern.

The shares (the kernel) define the method:

| Kernel | Shares (to right; next row; row after) | Character |
|--------|----------------------------------------|-----------|
| Floyd-Steinberg (1976) | 7/16 right; 3, 5, 1 /16 below | Fine, even stipple; the standard |
| Atkinson (Apple, 1984) | 1/8 each to six neighbours: only 6/8 of the error | Higher contrast; greys drift (a flat 30% grey comes out at about 25%, measured) |
| Jarvis, Judice and Ninke (1976) | 12 neighbours, /48 | Smoother, softer |
| Stucki (1981) | 12 neighbours, /42 | Like JJN, a little sharper |

## How it works

[`main.py`](main.py):

1. Load the picture (`simlab.load_png`), shrink it by *Dot size* (so dots
   are big enough to see), optionally to grey.
2. **Diffuse, by wavefronts.** The textbook loop goes row by row, pixel by
   pixel: far too slow in Python. But a pixel only waits for pixels whose
   x + k·y is smaller (k = 2 for Floyd-Steinberg and Atkinson, 3 for the
   wider kernels: every share goes to a pixel with a larger x + k·y). So
   all pixels on one line x + k·y = t can be rounded together, and NumPy
   needs only about width + k·height steps, each over a whole wavefront.
   A 480×300 picture takes about a quarter of a second.
3. Blow each dot up and show the still.

[`test_diffusion.py`](test_diffusion.py) checks that the wavefront order
gives exactly the textbook loop's result for every kernel, that
Floyd-Steinberg, Jarvis-Judice-Ninke and Stucki keep a flat grey's average
(away from the edges, where error is pushed off the picture), and
Atkinson's drift. `scripts/experiment-tests.sh` runs it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | Which render |
| Kernel | Floyd-Steinberg, Atkinson, Jarvis-Judice-Ninke, Stucki |
| Levels per channel | 2 to 8 |
| Colour | Each channel separately, or grey |
| Dot size | Picture pixels per dot |
| Show | Dithered, rounded without dithering, or the original |

## What to look for

- **Against ordered dithering**: compare with Dithering's Bayer pattern at
  2 levels: error diffusion has no repeating cross-hatch and keeps finer
  detail.
- **Worms**: in nearly flat areas, Floyd-Steinberg's dots line up into
  short curving chains; the wider kernels break them up.
- **Atkinson's contrast**: highlights and shadows go clean white and black,
  mid tones darken.

## Limits

- No serpentine scanning (alternating row direction, which reduces worms):
  it would break the wavefront order.
- Dithering in display values, not linear light.

## References

- Robert W. Floyd and Louis Steinberg, "An Adaptive Algorithm for Spatial
  Greyscale", Proceedings of the Society for Information Display (1976).
- J. F. Jarvis, C. N. Judice and W. H. Ninke, "A Survey of Techniques for
  the Display of Continuous Tone Pictures on Bilevel Displays", Computer
  Graphics and Image Processing (1976).
- Peter Stucki, "MECCA: A Multiple-Error Correction Computation Algorithm
  for Bi-Level Image Hardcopy Reproduction", IBM Research report (1981).
- Robert Ulichney, *Digital Halftoning* (1987).
