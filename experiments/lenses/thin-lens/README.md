# Thin Lens

A perfect lens with no thickness: depth of field with nothing else.

## The idea

An ideal lens sends every ray from one point of the scene to one point of
the film, following `1/f = 1/s + 1/v` for a scene distance `s` and a film
distance `v`. Turned round, that is a recipe for tracing rays: whatever part
of the lens a pixel's ray goes through, it must pass through the same point
at the focus distance. So pick random points on the lens and aim them all
there. Things at that distance are hit in the same place every time and stay
sharp; things in front or behind are hit all over and blur. Cook, Porter and
Carpenter (1984) introduced it, and it is still the camera in most path
tracers and films.

## How it works

[`expose.frag`](expose.frag) traces a few rays per pixel per frame and adds
them to a buffer; [`../shared/image.frag`](../shared/image.frag) shows the
average.

1. The pixel's place on a film 24 mm high, and the ray through the middle of
   the lens from there, give the point in focus.
2. A random point inside the iris, a polygon of blades of width `f / N`
   (`insideIris`), is where the ray starts.
3. The ray from there to the point in focus is followed into the
   [scene](../shared/scene.glsl).

Changing anything but the exposure starts the average again.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Focal length | Longer sees less and blurs more |
| Focus distance | What is sharp |
| f-number | The opening is focal length / f-number wide: small numbers blur more |
| Iris blades | The shape of every blur (0: round) |
| Scene | A table with lights far behind it, or a chart |
| Exposure | In stops; does not start the average again |
| Rays per pixel per frame | Faster to settle, slower to draw |

## What to look for

- **Every disc is the iris**, the same size at the same distance, wherever it
  is in the picture. [Real Lens](../real-lens/README.md) shows what real ones
  do.
- **Small bright lights** need many rays: a pixel finds a far-off bulb only
  by luck, so their discs are the last thing to settle.

## Limits

- No aberration, distortion or vignetting, and the same exposure whatever
  the f-number: a real picture at f/11 would be 30 times darker than at f/2.

## References

- Robert Cook, Thomas Porter and Loren Carpenter, "Distributed Ray Tracing",
  SIGGRAPH (1984).
- Michael Potmesil and Indranil Chakravarty, "A Lens and Aperture Camera
  Model for Synthetic Image Generation", SIGGRAPH (1981).
