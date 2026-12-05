# One-Bounce Refraction

The shortcut behind most glass in real-time games: bend the view ray once,
at the front surface, and look up what is behind.

## The idea

A renderer that draws triangles one at a time knows the front surface of a
glass object (that is the triangle being drawn) but not its back surface.
So it bends the view ray at the front, by Snell's law, and fetches the
colour of whatever lies in the bent direction, as if the glass went on for
ever. A Fresnel term mixes in the reflection.

The fetch is one of two things in an engine:

- an **environment map** (or a reflection probe) looked up in the bent
  direction: right for things far away;
- the **picture already drawn behind the glass** (a "grab pass" or
  refraction texture), read at a pixel shifted by how much the ray bent:
  cheapest of all, and the usual choice for water and windows.

Either way the light is bent only once. A real ray bends again where it
leaves, often in the other direction; that second bend, the true distance
through the glass and total internal reflection are all missing.

## How it works

All in [`glass.frag`](glass.frag):

1. Trace the view ray to the glass (`traceGlass` in
   [`../shared/scene.glsl`](../shared/scene.glsl)) and take the normal.
2. Fresnel by Schlick's approximation: `F = F0 + (1 − F0)(1 − cos θ)⁵`,
   with `F0 = ((n − 1)/(n + 1))²` (4% for n = 1.5).
3. The reflection: the scene along the mirrored ray.
4. The refraction: `refract(dir, n, 1/ior)`, then either the scene along
   that ray (*Along the bent ray*) or the scene without the glass at a
   pixel offset by the bend projected onto the screen (*Screen-space
   offset*), times Beer-Lambert absorption over a fixed *Assumed
   thickness*.
5. Mix: `refraction · (1 − F) + reflection · F`.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Sphere, rounded cube, torus or prism (shared by all four algorithms) |
| Index of refraction | 1.0 (no bend) to 2.6; presets for water, window glass and diamond |
| Tint, Tint density | The colour one unit of glass lets through, and how strongly it applies |
| Look up the scene | Along the bent ray, or screen-space offset |
| Screen-space strength | How many pixels a bend moves the lookup; an artistic knob, with no physical meaning |
| Assumed thickness | The distance used for absorption everywhere on the object |
| Show | Everything, refraction only, reflection only, or the Fresnel term |

## What to look for

- **No inversion.** The floor through the sphere stays upright and is
  stretched, where real glass shows it upside down and small (compare with
  [Ray-Traced Glass](../ray-traced/README.md)).
- **Flat glass is over-bent.** A slab (the Rounded cube seen face on) bends
  a ray at the front and back again by the same angle at the far side, so
  the true view through it is only shifted a little. One-bounce keeps the
  first bend, so the floor through the cube slides much further than it
  does in Ray-Traced Glass. Games tone this down with a strength knob.
- **Screen-space has no depth.** That lookup moves the picture behind by
  the same number of pixels whatever its distance, so near and far things
  shift together. Orbit around the Torus in both lookup modes and compare
  how the floor and the strip lights move through it. (In an engine the
  lookup also fails where the offset runs off the screen; here the picture
  behind is traced, so it never runs out.)
- **Flat colour.** With *Green bottle* the tint is the same at the centre
  and the rim, because the thickness is assumed.

## Limits

- One bend; no back surface, no internal reflections, no caustics.
- Absorption with a guessed thickness. Engines sometimes render the back
  faces' depth first to estimate it (Wyman 2005).
- Schlick's approximation instead of the full Fresnel equations; close for
  glass, poor near total internal reflection, which never arises here.

## References

- Chris Wyman, "An Approximate Image-Space Approach for Interactive
  Refraction", SIGGRAPH (2005).
- Christophe Schlick, "An Inexpensive BRDF Model for Physically-based
  Rendering", Computer Graphics Forum (1994).
- Tomas Akenine-Möller et al., *Real-Time Rendering* (4th ed.), section
  14.5.2, "Refractions".
