# Blinn-Phong

The shading model of fixed-function OpenGL and Direct3D, and of most games
until the mid-2000s: a diffuse term, a highlight, and a constant ambient
light.

## The idea

```
colour = ambient · kd
       + kd · max(n·l, 0) · light               Lambert diffuse
       + ks · (n·h)^s · light                   the highlight
```

- **Diffuse** (Lambert): light spread evenly in all directions, so it does
  not depend on where you look; only on how squarely the light hits,
  `n·l`.
- **Highlight**: Phong (1975) used the angle between the view and the
  light's mirror reflection; Blinn (1977) replaced it with the angle
  between the normal `n` and the **half vector** `h = normalize(l + v)`.
  A mirror would reflect the light towards you exactly when `n = h`; raising
  `n·h` to the *shininess* power `s` makes the highlight tighter as `s`
  grows.
- **Ambient**: everything not from the light, as a constant.

## How it works

[`material.frag`](material.frag) defines `shadeBall`; everything else (the
ball, the floor, the light, the studio, tone mapping) is in
[`../shared/scene.glsl`](../shared/scene.glsl), shared by all five models.

1. The three terms above, in linear light, with the diffuse colour
   converted from the display value of the parameter (`linear`).
2. With *Energy-normalised highlight* on, the highlight is multiplied by
   `(s + 8) / (8π)`. Without it, a sharper highlight is also a dimmer one,
   so shiny materials look darker overall; the factor keeps the reflected
   energy roughly constant (it is what turned Blinn-Phong into a usable
   "physically plausible" model in mid-2000s engines).
3. The highlight is multiplied by `n·l`, so it never shows on the unlit
   side.
4. *Ambient* scales the studio's average light from the direction the
   surface faces (`environmentDiffuse`), a little richer than a constant.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Diffuse colour | `kd` |
| Specular strength | `ks`: how bright the highlight is |
| Shininess | `s`: from broad (1) to pinpoint (1000) |
| Energy-normalised highlight | The `(s + 8)/(8π)` factor |
| Ambient | Strength of the fill light |

## What to look for

- **It always looks like plastic.** The highlight is the light's colour,
  the diffuse is the material's: exactly how coloured plastic behaves, and
  nothing else does. A metal's reflection takes on its colour, which this
  model cannot express.
- **No reflections, no Fresnel.** The strip light and the floor never
  appear in the ball, and the edges are no shinier than the middle. Compare
  with Cook-Torrance (**Compare with…**).
- **Normalisation.** The *Unnormalised (1990s)* preset with shininess
  raised from 30 to 500: the highlight shrinks *and* fades. With
  normalisation it shrinks and gets brighter, as a real one does.

## Limits

- Not energy conserving without the normalisation, and not reciprocal in
  its original form.
- No relation between parameters and physical properties: values that
  look right under one light look wrong under another.

## References

- Bui Tuong Phong, "Illumination for Computer Generated Pictures",
  *Communications of the ACM* (1975).
- James F. Blinn, "Models of Light Reflection for Computer Synthesized
  Pictures", SIGGRAPH (1977).
- Fabian Giesen, ["The Blinn-Phong normalization zoo"](https://www.farbrausch.de/~fg/stuff/phong.pdf) (2009).
