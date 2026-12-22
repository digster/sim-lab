# Real Lens

Every ray goes from the film out through each glass of a published design,
bending at every face. The faults of the picture are the lens's own.

## The idea

Kolb, Mitchell and Hanrahan (1995) replaced the renderer's ideal lens with
the real thing: read the designer's list of surfaces, and trace rays through
them as an optician would. Nothing in the code knows the words *vignetting*
or *distortion*. A ray that meets a rim is lost, so corners go dark; one that
bends a little too much lands a little wrong, so lines curve and edges
soften; blue bends more than red, so there are fringes.

## How it works

In [`expose.frag`](expose.frag), for each pixel and each ray:

1. Work out, with small-angle optics
   ([`../shared/lenses.glsl`](../shared/lenses.glsl), `idealLens`), where the
   film must be for the focus distance and where the iris appears to be from
   the film.
2. Pick a random point on a disc there, a third larger than the iris looks,
   since off the axis it looks shifted. What misses is stopped on the way.
3. Trace out through the faces, back to front (`outThrough`): meet the
   sphere, check the rim or the iris's blades, refract. The ray carries one
   colour, and each glass has its own index for it.
4. Follow what comes out into the [scene](../shared/scene.glsl), weighted by
   `cos⁴ θ`: film far from the axis sees the lens smaller, slanted and
   further away.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Lens | Six designs, from one glass to a fisheye |
| Focus distance, f-number, Iris blades, Scene, Exposure, Rays per pixel per frame | As in [Thin Lens](../thin-lens/README.md); an f-number wider than the lens allows is its widest |
| Colour spread of the glasses | 1 is real; 0 makes every glass colour-blind, 5 exaggerates |
| Film moved back | Focus by hand |

## What to look for

- **Cat's eyes.** *Portrait lens, wide open*: the lights' discs are round in
  the middle and pointed at the edge, all leaning round the centre. The front
  and back rims overlap like two coins. At f/4 the iris is smaller than
  either rim and they are round again.
- **A magnifying glass for a lens**: swirling, comet-shaped lights and a
  sharp patch only in the middle. That look is sold as an art lens.
- **Fisheye on the chart**: the picture is a circle, its lines bent and
  crowded at the rim.
- **The chart with the single lens** and *Colour spread* 5: red and blue
  copies of every line, further apart towards the edge.

## Limits

- No reflections (see [Lens Flare](../flare/README.md)) and no diffraction.
- Three wavelengths stand for the whole spectrum.
- Rays aimed at the pupil and stopped by a rim are wasted, so corners take
  longer to settle.

## References

- Craig Kolb, Don Mitchell and Pat Hanrahan, "A Realistic Camera Model for
  Computer Graphics", SIGGRAPH (1995).
- *Physically Based Rendering*, "Realistic Cameras":
  <https://pbr-book.org>, whose scaled lens tables these follow.
