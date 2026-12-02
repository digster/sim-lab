# Clear Coat

Car paint, lacquered wood, varnish, a coated carbon-fibre part: a smooth,
transparent layer over a rougher, coloured one. You see two reflections at
once: a sharp, uncoloured mirror from the coat and a soft, tinted sheen from
the base beneath it.

## The idea

Two BRDFs stacked. The **coat** is a thin dielectric (index ~1.5, so
`F0 = 0.04`) with its own, usually tiny, roughness. Whatever the coat
reflects, `Fc`, never reaches the base, so the base's contribution is
scaled by what passes through:

```
f = base · (1 − Fc) + coat specular
```

That is the model in Filament and in Autodesk Standard Surface. The base is
an ordinary metallic-roughness GGX surface (see
[Cook-Torrance GGX](../cook-torrance/README.md)). Because Fresnel rises at
grazing angles, the coat dominates at the ball's rim and the base in the
middle.

**Metallic flakes**, as in metallic car paint, are tiny tilted mirrors
inside the base. Each catches the light at a slightly different angle, so
the paint glitters.

## How it works

All in [`material.frag`](material.frag), in `shadeBall`:

1. **Flakes**: the surface is divided into small cells; each tilts the
   base's normal by a random amount (`hash3`), and adds a very sharp extra
   GGX lobe weighted by *Metallic flakes*.
2. **Base**: GGX direct light and the studio's light (split sum), as in
   Cook-Torrance.
3. **Coat**: a GGX lobe with the coat's roughness and Kelemen's cheap
   visibility term (fine for a smooth layer), its Fresnel `Fc` at the
   light's half vector, and the studio's reflection weighted by Fresnel at
   the viewing angle.
4. The base is multiplied by `1 − Fc` and the coat added on top.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Base colour, Base metallic, Base roughness | The paint under the coat |
| Coat strength | 0: no coat; 1: a full layer |
| Coat roughness | 0: a perfect mirror; higher for a satin varnish |
| Metallic flakes | How much the base glitters |

## What to look for

- **Two highlights.** Near the key light's reflection: a pinpoint from the
  coat inside a broad glow from the base.
- **The rim.** At grazing angles the coat reflects the studio strongly; the
  colour shows through only in the middle.
- **Coat off** (preset): the paint loses its depth and its sharp
  reflection, and looks like rubbery plastic.
- **Flakes** glitter as you orbit (they are fixed to the surface).

## Limits

- No light bouncing between the layers, and no absorption in the coat
  (real coats tint and darken what is beneath, more at grazing angles).
- Flakes are cells of a fixed size: they alias when the ball is small on
  screen.

## References

- [Filament's documentation](https://google.github.io/filament/Filament.html), section 4.9 (clear coat model).
- Autodesk, *Standard Surface* specification (2019), the coat layer.
- Andrea Weidlich and Alexander Wilkie, "Arbitrarily Layered
  Micro-Facet Surfaces", GRAPHITE (2007).
