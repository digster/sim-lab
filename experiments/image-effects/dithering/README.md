# Dithering

Showing a picture with only a few levels per colour channel. Rounding
makes flat bands; adding a pattern before rounding trades them for grain
or a regular cross-hatch whose average is right.

## The idea

With two levels per channel (black or white, or eight colours), rounding
each pixel to the nearest level turns every gradient into a hard step:
everything brighter than 0.5 is white. **Dithering** adds a value t to
each pixel before rounding down:

    out = floor(v · n + t) / n      (n + 1 levels)

If t is spread evenly over 0..1 across neighbouring pixels, a fraction v of
them round up, so the area's average comes out right.

- **Threshold** (t = 0.5 everywhere): plain rounding.
- **Random noise** (t random per pixel): right on average, but the random
  clumps and gaps look like grain.
- **Bayer matrix** (Bayer, 1973): t from a fixed 8×8 pattern of thresholds,
  arranged so that as the value rises, pixels switch on as evenly spread as
  possible. Built by recursion from the 2×2 pattern
  [0 2; 3 1]: each step tiles four copies, times four, plus the 2×2
  pattern's value for the quadrant. The result is a regular cross-hatch,
  and each pixel needs only its own value and position.

## How it works

[`dither.frag`](dither.frag): each "dot" is *Dot size* screen pixels
wide (so patterns can be seen); its colour (or luminance) comes from the
picture at the dot's centre, t from the method, and the rounding as above.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Picture | Which render (the clouds' gradients show banding best) |
| Method | Threshold, random noise, Bayer 8×8 |
| Levels per channel | 2 to 8 |
| Colour | Each channel separately, or grey |
| Dot size | Screen pixels per dot |

## What to look for

- **Banding**: *Threshold* at 2 to 4 levels on the clouds: flat bands of
  colour where there were gradients.
- **Grain against pattern**: *Random noise* and *Bayer* at 2 levels, then
  the divider: both recover the gradients; noise looks like film grain,
  Bayer like a woven cross-hatch.
- **More levels**: at 6 to 8 levels the dither pattern almost disappears
  and only fine banding remains to be hidden.

## Limits

- Ordered dithering's regular pattern is visible at large dot sizes;
  error diffusion (this experiment's Python algorithm) avoids it but must
  process pixels in order.
- Colour dithering here is per channel in display values; dithering in
  linear light (or in a perceptual colour space) matches brightness better.

## References

- Bryce E. Bayer, "An Optimum Method for Two-Level Rendition of
  Continuous-Tone Pictures", IEEE International Conference on
  Communications (1973).
- Robert Ulichney, *Digital Halftoning* (1987).
