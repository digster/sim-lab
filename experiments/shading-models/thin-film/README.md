# Thin-Film Iridescence

The colours of soap bubbles, oil on a wet road and the purple sheen of a
coated lens. They come from interference, not pigment: a film a few hundred
nanometres thick reflects light from its top and its bottom, and the two
reflections add up for some wavelengths and cancel for others.

## The idea

Light meets a film of index `n2` and thickness `d` lying between the
outside (`n1 = 1`) and a substrate (`n3`). Part reflects at the top; part
crosses the film, reflects at the bottom and comes back out. The second
wave has travelled further, by a phase

```
δ = (2π / λ) · 2 · n2 · d · cos θ2
```

where `θ2` is the angle inside the film (from Snell's law). Summing all the
round trips gives the **Airy reflectance**:

```
R = |r12 + r23 e^{iδ}|² / |1 + r12 r23 e^{iδ}|²
```

with `r12`, `r23` the Fresnel amplitude coefficients of the two interfaces
(for s- and p-polarised light, averaged). The sign of each `r` carries the
half-wave flip of reflecting off a denser medium.

`R` depends on the wavelength `λ`, so the film reflects a **spectrum**,
not a single number. To see its colour, weigh that spectrum with the eye's
**colour matching functions** (CIE 1931) into XYZ, then convert to RGB.

## How it works

All in [`material.frag`](material.frag):

1. `filmThickness`: thinner at the top, where liquid drains away, with
   swirls of noise that drift over time (*Flow speed*).
2. `filmReflectance`: the Airy formula at one wavelength and angle.
3. `filmColour`: 16 wavelengths from 400 to 700 nm, weighted by an
   analytic fit of the CIE functions (Wyman, Sloan and Shirley 2013) into
   XYZ, converted to linear sRGB and white-balanced so a film reflecting
   everything would look white.
4. `shadeBall`: a GGX specular lobe (as in Cook-Torrance) whose Fresnel term
   is the film's colour, for the key light and the studio, over the dark
   inside of the bubble (or water, or glass).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Film thickness (nm) | The average thickness: sets which colours appear |
| Thickness variation | How much it swirls |
| Film refractive index | 1.33 soapy water, 1.47 oil, 1.38 magnesium fluoride |
| Behind the film | Air (a bubble), water (an oil slick) or glass (a lens coating) |
| Roughness | Of the film's surface |
| Flow speed | How fast the swirls drift |

## What to look for

- **Colour bands follow thickness.** The sequence of colours with
  increasing thickness is Newton's: a very thin film looks black, then
  grey and white; thicker, it runs through yellow, red, violet, blue and
  green, and repeats in paler orders. Thick films fade to pastel, because
  many wavelengths' peaks overlap.
- **Black at the top.** A soap film thinner than about 30 nm reflects
  almost nothing: the two reflections cancel for every wavelength (the
  half-wave flip at one interface only). Bubbles go black just before they
  burst.
- **Angle changes colour.** Orbit: the path inside the film shortens at
  grazing angles, shifting the colours.
- **Anti-reflection coating** (preset): a quarter-wave layer cancels
  reflections in the middle of the spectrum, leaving the faint purple of
  camera lenses.

## Limits

- 16 wavelengths are enough for thin films; very thick ones need more, or
  their fine bands alias into noise.
- No light transmitted through the film (a real bubble shows what is behind
  it), and the film is uniform within each pixel.

## References

- Laurent Belcour and Pascal Barla, "A Practical Extension to Microfacet
  Theory for the Modeling of Varying Iridescence", SIGGRAPH (2017).
- Max Born and Emil Wolf, *Principles of Optics*: thin-film interference.
- Chris Wyman, Peter-Pike Sloan and Peter Shirley, "Simple Analytic
  Approximations to the CIE XYZ Color Matching Functions", JCGT (2013).
