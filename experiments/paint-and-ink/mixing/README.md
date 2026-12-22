# Why Blue and Yellow Make Green

Because each takes its share of the light, and green is what neither of them takes.

## The idea

A yellow paint is yellow because it soaks up violet and blue. A blue paint soaks up red, orange and yellow. Mix them, and every ray
of light that comes out again has met grains of both. Violet and blue are gone, red and yellow are gone. What is left is what both can
spare: **green**.

Yellow and blue *light* is another matter. Two lamps on a white wall add up, and yellow and blue together have some of everything:
the wall is white or grey. A screen mixes light. That is why paint programs that average colours get mud where a painter gets green.

**Kubelka and Munk** (1931) made this a sum. Every paint has two numbers for every wavelength: how much it soaks up (K) and how much it
scatters back (S). In a mixture the Ks add up and the Ss add up, by amount. And a thick layer reflects

```
R = 1 + K/S − √((K/S)² + 2 K/S)
```

## How it works

[`spectra.ts`](spectra.ts): nine pigments, each a curve of 31 numbers from violet to red, and four ways of mixing two of them.

| Way | Adds up |
|---|---|
| As light | What they reflect, averaged |
| As glass | What each lets through, multiplied |
| As paint, three numbers | K and S, for red, green and blue only |
| As paint, whole spectrum | K and S, for 31 wavelengths |

`seen` turns a spectrum into a colour by way of the eye's three curves and daylight.

## Parameters and controls

| | |
|---|---|
| First, Second paint | |
| Share of the second | Or drag over the strips |
| Show: Every pair | All thirty-six mixtures: as light above the diagonal, as paint below |

## What to look for

- **The white curve** is high only where *both* coloured curves are. For yellow and phthalo blue that is one narrow hill, near 510 nm.
- **Which blue?** Phthalo blue reaches into the green and makes a clean one. Ultramarine hardly does: its green is dull. Painters keep
  both.
- **A little blue goes a long way in white.** Blue pigments soak up much and scatter little.
- **Red and green paint make brown**; as light they make a dull orange.
- **Three numbers are nearly enough.** They get the green, but too vivid.

## Limits

- The curves are drawn after the shape of measured ones, with a few steps and humps each. They are not measurements.
- Thick, opaque layers only. For thin ones over a ground, see [Watercolour](../watercolour/README.md).

## References

- Paul Kubelka and Franz Munk, "Ein Beitrag zur Optik der Farbanstriche", Zeitschrift für technische Physik 12 (1931).
- Chet Haase and Gary Meyer, "Modeling Pigmented Materials for Realistic Image Synthesis", ACM Transactions on Graphics 11 (1992).
- Šárka Sochorová and Ondřej Jamriška, "Practical Pigment Mixing for Digital Painting", SIGGRAPH Asia (2021).
- Chris Wyman, Peter-Pike Sloan and Peter Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions",
  Journal of Computer Graphics Techniques 2 (2013).
