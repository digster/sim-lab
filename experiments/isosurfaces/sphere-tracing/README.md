# Sphere Tracing

No mesh: every pixel's ray marches through the field, stepping each time by
the field's value, and stops where it reaches zero. Exact at any screen
resolution; the cost is a loop per pixel, every frame.

## The idea

A signed distance function says, at every point, how far the nearest
surface is (negative inside). Standing at a point where it reads d, a
sphere of radius d around you is empty, so a ray can move forward by d
without passing through anything. Near the surface d shrinks, and the ray
slows down as it approaches; far away it takes big strides (Hart, 1996):

    t ← t + d(ray(t)),   stop when d < ε t.

The field here is only *nearly* a distance: the smooth minimum that merges
the blobs, and the gyroid's |g| / slope, can read more than the true
distance in places. A step a little shorter than the field (*Step length*
0.9) keeps the ray from jumping through a surface; above 1 it starts to.

## How it works

[`trace.frag`](trace.frag): the camera ray for the pixel, clipped to the
grid's box (the meshers' domain); up to *Most steps per ray* steps; a hit
when the field is under 0.0005 × the distance travelled (about half a
pixel's width at this field of view). The normal is the field's gradient,
from four samples on a tetrahedron. The field and the shading are in
[`../shared/field.glsl`](../shared/field.glsl), the same formulas and light
as the meshers' view.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Blobs, machined part, gyroid |
| Animate | Off: the shapes stay as at time 0 |
| Show | The shaded surface, or how many steps each pixel took |
| Most steps per ray | Rays that run out of steps miss |
| Step length (× the field) | Below 1: safer, slower; above 1: faster, and rays overshoot thin walls |

## What to look for

- **No resolution to lower.** Compare *Coarse (12 cells)* in a mesher with
  this: the surface here is as smooth as the screen.
- **Steps taken.** Rays heading straight at the surface arrive in a few
  steps; rays grazing it crawl alongside, and the silhouettes and the
  gyroid's tunnels light up.
- **Too few steps (16)**: grazing rays give up before they arrive, and
  whole parts of the machined part vanish: inside the holes and along its
  far edges, the background shows through.
- **Overstepping (1.5)** on the gyroid: steps longer than the distance jump
  through the nearest walls and land on walls behind them, so the shape
  looks different from the same view at 0.9.

## Limits

- Needs a field that bounds the distance; a general implicit function
  (any f with f = 0 on the surface) has to be scaled by its largest slope,
  or the ray oversteps.
- Every frame, every pixel, the whole march again: costly for fields that
  are expensive to evaluate, and nothing to export, collide with or edit.

## References

- John C. Hart, "Sphere tracing: a geometric method for the antialiased ray
  tracing of implicit surfaces", The Visual Computer 12 (1996).
- Inigo Quilez, "Distance functions" and "Smooth minimum" (iquilezles.org).
- Benjamin Keinert, Henry Schäfer, Johann Korndörfer, Urs Ganse and Marc
  Stamminger, "Enhanced Sphere Tracing", Smart Tools and Apps for Graphics
  (2014): over-relaxed steps that back off when they overshoot.
