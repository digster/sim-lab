# Lens Flare

Light that bounces twice between a lens's glasses still reaches the film, in
the wrong place. Every pair of surfaces makes its own ghost.

## The idea

A bare glass face reflects about 4 to 6% of the light. One reflection sends
it back out of the front. **Two** send it on to the film, faint and out of
focus: a **ghost**. A lens with `k` reflecting faces has `k (k − 1) / 2` ways
of doing that, 45 for a double Gauss. Each pair acts as a slightly different
lens, so each ghost has its own size, place and colour, strung along the
line through the light and the middle of the picture.

Hullin and others (2011) made it fast: for each pair, send a sheet of
parallel rays through the lens on the graphics card, and draw the sheet where
it lands.

## How it works

1. [`ghosts.ts`](ghosts.ts) lists the pairs, traces three rays through each
   to judge how bright it will be (`brightness`: what the reflections leave,
   over how far it is spread), and finds the part of the front glass that
   feeds it (`window`). The brightest are drawn; the first 16 of the double
   Gauss's 45 hold 98% of the light.
2. In [`main.ts`](main.ts), a 40 × 40 sheet of rays covers that part. The
   **vertex shader** traces each corner: in through the faces to the far one,
   back to the near one, and on to the film.
3. The **fragment shader** cuts away what met a rim or the iris's blades, and
   brightens the rest by how much the sheet has been squeezed, its area on
   the glass over its area on the film.
4. All this for red, green and blue, whose indices differ.

**Coating.** A layer a quarter of a wavelength thick reflects from its top and
bottom, half a wave out of step, and the two cancel. That works fully for
one colour only (green here), so what is left is violet. With magnesium
fluoride it cuts the double Gauss's ghosts about 200 times, 14 for each
reflection.

**The star** is diffraction at the iris: the squared Fourier transform of a
polygon, summed edge by edge over nine wavelengths. Each edge throws a streak
both ways, so an odd number of blades gives twice as many rays, an even
number as many as blades.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Lens | Six designs |
| f-number, Iris blades | The iris, whose shape ghosts take |
| Coating | Bare glass, or one layer of magnesium fluoride |
| Ghosts drawn | How many, brightest first |
| One ghost at a time | Shows one, with its path through the lens |
| Ghosts', star's brightness, Exposure | |

## What to look for

- **They move against the light.** Ghosts on the far side of the picture's
  middle run the other way when the light moves.
- **One ghost, and its path**: step through them and see which two faces
  each comes from.
- **Bright curved lines** inside some ghosts are caustics: the sheet folds
  over itself.
- **Bare glass** (its preset turns the brightness down eight times): why
  lenses had three or four glasses until coatings came in the 1940s.
- **Stop down** and the ghosts shrink with the iris, while the star grows.

## Limits

- Brightness is scaled to be seen: the sun is some 10⁵ times brighter than
  what a coated ghost makes of it, and the star is drawn 60 times larger
  than life.
- Two reflections only; four-bounce ghosts are fainter by another factor of
  the reflectance squared.
- Where a ghost's edge is a rim of a glass, not the iris, the sheet's squares
  can show as steps.

## References

- Matthias Hullin, Elmar Eisemann, Hans-Peter Seidel and Sungkil Lee,
  "Physically-Based Real-Time Lens Flare Rendering", SIGGRAPH (2011).
- Sungkil Lee and Elmar Eisemann, "Practical Real-Time Lens-Flare
  Rendering", Computer Graphics Forum 32 (2013).
- H. Angus Macleod, *Thin-Film Optical Filters* (quarter-wave coatings).
