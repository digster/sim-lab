# Wrap Lighting

The oldest real-time trick for soft, translucent materials: let the light
"wrap" around the object a little further than it would on an opaque one.

## The idea

An opaque, matte surface is lit by Lambert's law: brightness follows
`n·l`, the cosine between the surface normal and the direction to the
light, and is zero from the terminator (where `n·l = 0`) onwards. On a
translucent object, light that enters on the lit side scatters and comes
out a little way round, past the terminator, softening it.

Wrap lighting imitates that by shifting the falloff:

```
wrapped = max((n·l + w) / (1 + w), 0)
```

With `w = 0` this is Lambert; with `w = 1` light reaches all the way to the
far side. The extra band, `wrapped − lambert`, is tinted with a deeper
version of the material's colour, as light that travelled further inside
would be. Simon Green described it for skin in *GPU Gems* (2004); it is
still used for foliage and stylised skin.

## How it works

All in [`jelly.frag`](jelly.frag): trace the jelly
([`../shared/scene.glsl`](../shared/scene.glsl)), take the normal, add the
Lambert term, the tinted wrap band and the room's light, then a Fresnel
mix with the reflected room for the wet, glossy surface.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Fluted mould, cube or dome (shared by all four) |
| Colour, Colour density | The jelly's colour; density only matters for the shadow here |
| Cloudiness | Only dims the coloured shadow here: this model has no volume |
| Wrap | 0: plain diffuse; 1: light wraps all the way round |
| Show | Everything, without the wrap, or the wrapped band alone |

## What to look for

- **Soft, but solid.** The terminator is soft and coloured, but you cannot
  see the plate through the jelly, and it does not glow when lit from
  behind. Compare with [Single Scattering](../single-scattering/README.md).
- **Backlighting is its weak spot.** The key light is behind the jelly, so
  most of what you see faces away from it: Lambert gives nothing there, and
  wrapping only brightens the band near the terminator.
- *Show: The wrapped band only* shows where the trick adds light: a stripe
  along the silhouette nearest the light.

## Limits

- No transmission, no refraction, no thickness: an opaque surface with a
  softer falloff.
- Not energy conserving as written; a larger wrap simply adds light.

## References

- Simon Green, "Real-Time Approximations to Subsurface Scattering", *GPU
  Gems*, chapter 16 (2004).
- Tomas Akenine-Möller et al., *Real-Time Rendering* (4th ed.), section
  9.11, "Subsurface Scattering".
