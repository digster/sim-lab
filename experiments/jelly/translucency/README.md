# Thickness Translucency

The backlight trick from Frostbite (Barré-Brisebois and Bouchard, GDC 2011),
used for skin, leaves, wax, ice and jelly in many games: light shining
through thin parts, attenuated by thickness.

## The idea

When a light is behind a thin, translucent object, you see it glow through,
most strongly where you look towards the light and where the object is
thin. The trick adds that glow to ordinary opaque shading:

```
h  = normalize(l + n · distortion)      the light, bent by the surface
LT = scale · max(v · −h, 0)^power · T(thickness)
```

- `v · −h` is large when the viewer looks towards the light through the
  object. *Normal distortion* lets the surface's shape bend that lobe, as
  if refraction steered it.
- *power* and *scale* shape the lobe: an artistic, not a physical, model.
- `T(thickness)` dims it by the material between the light and the point.
  In the original, thickness comes from a per-vertex map baked by
  computing ambient occlusion of the inverted mesh. Here it is traced: the
  distance from the point through the jelly towards the light
  (`traceInside`), and `T = e^(−(σa + σs/2) · thickness)` per colour.

## How it works

All in [`jelly.frag`](jelly.frag): opaque Lambert shading and room light,
plus the translucency lobe times the jelly's colour and the attenuation,
plus a little of the room's light from behind through the same thickness;
then the Fresnel mix with the reflection.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape, Colour, Colour density | As in the other algorithms; density scales absorption |
| Cloudiness | Adds to the attenuation (half of the scattering counts as loss) |
| Normal distortion | 0: the lobe follows the light only; 1: the surface bends it strongly |
| Lobe power | Narrow (high) or broad (low) glow around the light's direction |
| Lobe scale | How bright the glow is |
| Show | Everything, the translucency alone, or the thickness towards the light (white = 2 units or more) |

## What to look for

- **Thin parts glow.** The ribs of the mould and the rim of the dome light
  up red; the thick core stays dark. *Show: Thickness towards the light*
  explains why.
- **Orbit towards the light.** Drag so the camera looks into the key light
  through the jelly: the glow grows. Orbit to the light's side and it
  fades: it is a lobe around the light's direction.
- **Still opaque.** As with wrap lighting you cannot see the plate through
  the jelly; nothing is refracted.

## Limits

- The glow is a lobe, not light spreading through the volume; it ignores
  the path light actually takes and multiple scattering.
- Thickness is measured along a straight line to the light, ignoring
  refraction at the far surface.

## References

- Colin Barré-Brisebois and Marc Bouchard, "Approximating Translucency for
  a Fast, Cheap and Convincing Subsurface Scattering Look", GDC (2011).
- Colin Barré-Brisebois, "Approximating Translucency Revisited" (GDC 2012
  talk and later blog posts).
