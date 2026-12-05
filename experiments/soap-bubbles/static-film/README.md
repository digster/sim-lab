# Static Film

A soap bubble whose film thickness is a formula: thin at the top, thick at
the bottom, gently stirred. The point is the optics: how a thickness
becomes a colour.

## The idea

**The film's shape.** Gravity drains a bubble's water downwards, so its
film is thinnest at the top. Here the thickness is

```
d(y) = top + (bottom − top) · ((1 − y) / 2)^profile        (y from −1 at the bottom to 1 at the top)
```

times `1 + 0.8 · swirl · (noise − 0.75)`, two octaves of slowly moving
noise that stand in for the swirls real films always have.

**The film's colour.** For each point the ray meets, `soapFilm` in
[`../shared/film.glsl`](../shared/film.glsl) computes the film's
reflectance for 16 wavelengths from 400 to 700 nm. Per wavelength and
polarisation, the Airy formula sums every reflection inside the film:

```
R = |r₁₂ + r₂₃ e^{iδ}|² / |1 + r₁₂ r₂₃ e^{iδ}|²,      δ = (2π/λ) · 2 n d cos θt
```

with `r₁₂`, `r₂₃` the Fresnel amplitude coefficients of the front (air to
water) and back (water to air) surfaces. The 16 reflectances are weighted
by the CIE colour matching functions into a colour and white-balanced, so a
film that reflected everything would look white.

**The bubble.** A ray meets the film twice. The front reflects the studio
in the mirror direction; the back reflects it too, from inside, back out
through the front; what passes both shows the studio behind. The film is
far too thin to bend light, so the background is not distorted.

## How it works

All in [`bubble.frag`](bubble.frag): `thickness` is the formula above;
`main` intersects the unit sphere and adds the front reflection, the back
reflection and what passes through.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Thickness at the top, at the bottom | The two ends of the drainage profile, in nanometres |
| Drainage profile | How quickly thickness grows downwards: below 1, mostly thick; above 1, mostly thin |
| Swirls | How much the noise varies the thickness |
| Show | The bubble, the film thickness (black 0, white 1000 nm), or the front reflection alone |

## What to look for

- **Bands follow thickness.** Compare the bubble with *Show: Film
  thickness*: the colour sequence repeats down the bubble, one order of
  magenta-green-gold per extra half wavelength of optical path.
- **Black film.** *About to pop*: the top, at 10 nm, reflects almost no
  light at any wavelength: the reflection off the front surface (air to
  water) is flipped by half a wave and the one off the back is not, so
  with almost no delay between them they cancel.
- **Thick films are pale.** *Fresh bubble*: at 1400 nm the bottom's
  colours are faint; *Even film* at 500 nm is one colour all over, apart
  from the shift with viewing angle at the rim (`cos θt` in δ).

## Limits

- The thickness is prescribed, not simulated (see
  [Draining Film](../draining-film/README.md)).
- Reflections are looked up in the studio directly; light bouncing more
  than once between the two films is ignored.

## References

- Eugene Hecht, *Optics* (5th ed.), chapter 9.
- Chris Wyman, Peter-Pike Sloan and Peter Shirley, "Simple Analytic
  Approximations to the CIE XYZ Color Matching Functions", JCGT (2013).
- Andrew S. Glassner, "Soap Bubbles: Part 2", IEEE Computer Graphics and
  Applications (2001).
