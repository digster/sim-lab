# Velvet

Fuzzy cloth: dark where it faces you, glowing at its edges.

## The idea

Velvet, velour and peach skin are covered in short fibres standing up from
the surface. Looking straight down, you see between the fibres into the
shaded, deeply coloured pile; looking across the surface at a grazing angle,
you see the fibres' sides, which catch the light. So velvet does the
opposite of what a plastic does: its highlights are at its silhouette and
its centre is dark.

A microfacet model can capture this with an unusual distribution of facet
normals: the fibres' sides face sideways, so the distribution peaks where
the half vector is nearly perpendicular to the surface. Estevez and Kulla's
"Charlie" sheen (2017):

```
D(h) = (2 + 1/α) · sin(θh)^(1/α) / (2π)
V    = 1 / (4 (n·l + n·v − (n·l)(n·v)))       (Neubelt and Pettineo, 2013)
f_sheen = sheen colour · D · V
```

`α` is the sheen's roughness: small values give a sharp rim, large ones a
soft glow. A diffuse layer under it gives the pile's colour.

## How it works

All in [`cloth.frag`](cloth.frag), with the cushion and studio in
[`../shared/fabric.glsl`](../shared/fabric.glsl): for the key and the rim
light, a Lambert term for the pile and the sheen lobe, with the key's soft
shadow; for the studio's light, the pile's colour plus a sheen glow rising
towards grazing angles. The sheen colour is a lighter version of the
cloth's colour (the fibres are the same dye, lit from the side).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Colour | The cloth's colour |
| Sheen | How strong the fibres' sheen is |
| Sheen roughness | Sharp rim (low) to soft glow (high) |
| Show | Velvet; the same colour as matte cloth without the sheen; or the sheen alone |

## What to look for

- **Dark middle, bright rim.** Compare *Velvet* and *Same colour, matte*:
  the rims light up and the top darkens relative to the edges.
- **The rim light.** The cool rim light behind picks out the far edges,
  as in fabric photography.
- **Velour versus velvet.** *Velour* (rough sheen) glows broadly;
  *Royal blue velvet* has a tighter rim.

## Limits

- One sheen lobe: no individual fibres, no crushed or brushed patterns
  (where velvet's pile is pressed one way, it shades differently).
- The studio's sheen contribution is an approximation, not integrated.

## References

- Alejandro Conty Estevez and Christopher Kulla, "Production Friendly
  Microfacet Sheen BRDF" (2017).
- David Neubelt and Matt Pettineo, "Crafting a Next-Gen Material Pipeline
  for The Order: 1886", SIGGRAPH course (2013).
- Michael Ashikhmin, Simon Premože and Peter Shirley, "A Microfacet-based
  BRDF Generator", SIGGRAPH (2000): the first velvet microfacet model.
