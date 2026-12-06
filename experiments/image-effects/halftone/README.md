# Halftone

Printing with inks that are either on the paper or not: cyan, magenta,
yellow and black dots on grids turned to different angles, larger where
the picture needs more ink. Look closely at any printed magazine photo.

## The idea

A printing press cannot print grey: a spot gets ink or it does not. So
shades are made of **dots** on a regular grid (the screen), each dot's
area matching how much ink that part of the picture needs. From a
distance the eye averages them.

Colour printing uses four inks, **cyan, magenta, yellow and black**
(CMYK), each subtracting from white paper what its colour absorbs. Each ink
gets its own screen, turned to a different angle (traditionally 15° for
cyan, 75° magenta, 0° yellow, 45° black), so that the four grids do not
line up and beat against each other into moiré; instead they form small
rosettes.

## How it works

[`halftone.frag`](halftone.frag), for each pixel and each ink:

1. Turn the pixel's position into that ink's rotated grid and find the
   cell it is in.
2. Read the picture at the cell's centre and work out the ink needed:
   RGB to CMYK, black taking the part common to all three
   (k = 1 − max(r, g, b); c = (1 − r − k)/(1 − k), and so on).
3. Draw a dot of that area: radius √(amount / π) cell widths, with a
   pixel-wide antialiased edge.

The four inks multiply on paper, as transparent inks do. *Black ink only*
prints a single black screen from the picture's luminance, as newspapers
did for photographs.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | Which render |
| Screen spacing | Screen pixels between dots: small, a fine screen; large, coarse dots |
| Black ink only | One black screen at 45° |

## What to look for

- **Rosettes**: the small flower-like patterns where the four screens
  meet; try a spacing of 6 to 10.
- **Coarse screens**: at 24 or more, the picture only appears from a
  distance (or with the divider).
- **Black only**: the newspaper look.

## Limits

- Inks are ideal and transparent; real inks spread (dot gain) and are not
  pure.
- The black generation is the simplest one (full under-colour removal).

## References

- Robert Ulichney, *Digital Halftoning* (1987).
- Henry R. Kang, *Digital Color Halftoning* (1999).
