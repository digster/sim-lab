# Colour from Layers

Pile up clear films and see what colour they are.

## The idea

At every boundary between two clear things a little light turns back: 4% where air meets glass. With several boundaries there are several echoes, and they meet again above. For each
wavelength they add up or cancel, by how much further each has come.

One film is the simplest case. A soap film is coloured, for it has a front and a back. The rest is adding more of them.

**Exactly.** Echoes make echoes of their own, to and fro between all the boundaries. Adding them one by one never ends. Instead follow the *whole* wave through a layer, up-going and down-going
part together: that is a 2 × 2 matrix, and a pile of layers is their product (Abelès, 1950). Indices are complex numbers: the second part is how much a layer soaks up.

## How it works

[`optics.ts`](optics.ts): `pile` multiplies the matrices, from the ground upwards, for both polarisations. `seen` makes a colour of what comes back at every wavelength.

The tests check it against formulas known for one boundary (Fresnel), one film (Airy) and a mirror of quarter waves, and that clear layers neither lose nor make light.

## Parameters and controls

| | |
|---|---|
| First film, Second film, How many times | |
| The second film last too | Whether there is a gap under the last film |
| On | What it all lies on |
| Brightness of the lamp | A soap film sends back a tenth at most: it needs a bright lamp |
| Drag up and down over the map, or along the strip | The slant of the light |

## What to look for

| Preset | Sends back | Why |
|---|---|---|
| A beetle's back | 41% at 542 nm | Twenty-three layers of chitin and melanin |
| A soap film | A tenth at most | Two boundaries. Bands of colour in the map are what you see on a draining bubble |
| Coated spectacles | 1.3%, against 4.3% bare | A quarter wave of the right stuff: the echoes cancel for green, and what little is left looks purple |
| A mirror for one colour | Nearly 100% round 548 nm | Two clear things, and it is a better mirror than silver, for that colour |
| Titanium, heated | From bronze to blue to pale | Oxide growing from 24 to 48 to 70 nm. Jewellers do it with a flame |

- **The map leans to the right**: at a slant a film must be *thicker* to show the same colour. That surprises everyone. The echo inside is longer, but the part of the way it runs ahead outside is
  longer still.
- **More layers, purer colour**: set *How many times* from 1 to 30 and watch the hill get tall and narrow.

## Limits

- Layers are endless, flat and smooth. Real ones vary, and their colours are softer.
- Indices are the same for all wavelengths. For metals that is coarse.

## References

- Florin Abelès, "Recherches sur la propagation des ondes électromagnétiques sinusoïdales dans les milieux stratifiés", Annales de Physique 12 (1950).
- Max Born and Emil Wolf, *Principles of Optics*, chapter 1.6.
- Tom Lekner, *Theory of Reflection* (2016).
