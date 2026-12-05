# Soap Bubbles

Colour from a sheet of water thinner than a wavelength of light. A bubble
with a fixed film, a bubble whose film drains and swirls until it pops,
and a cluster of bubbles sharing walls.

## The problem

A soap film is a sheet of water, stabilised by soap, a few hundred
nanometres thick, with air on both sides. It has no colour of its own.
Light reflects off its front surface and off its back surface; the two
reflections leave together, but the one from the back has travelled twice
through the film, so it is delayed. Whether the two waves add up or cancel
depends on that delay compared with the wavelength:

```
δ = (2π / λ) · 2 n d cos θt
```

(film thickness `d`, index `n = 1.33`, angle inside the film `θt`). A film
400 nm thick reflects some wavelengths strongly and cancels others, so it
looks coloured; a different thickness picks different colours. That is
**thin-film interference**, and the colour of a bubble is a map of its
thickness:

- above about 1000 nm, the colours of many wavelengths overlap and wash
  out to white;
- from about 1000 down to 200 nm, the bright bands of magenta, green, gold
  and blue (several "orders" of the same sequence);
- below about 30 nm, every wavelength cancels: **black film**, the sign
  that a bubble is about to pop.

Bubbles change because their films do: gravity drains the water down, so
a bubble thins at the top; air currents and evaporation stir and thin it
further. And in foam, bubbles share walls whose shape is set by surface
tension: Plateau's laws.

## The algorithms

All three share [`shared/film.glsl`](shared/film.glsl): the film's
reflectance (the Airy formula per wavelength and polarisation, summed over
16 wavelengths with the CIE colour matching functions, as in
[Shading Models' thin film](../shading-models/thin-film/README.md)), and a
dark studio with a softbox and a strip light for the films to reflect.

| Algorithm | Film thickness from | Shows |
|-----------|---------------------|-------|
| [Static Film](static-film/README.md) | A formula of height, plus slow swirls | The colour sequence, top to bottom; black film |
| [Draining Film](draining-film/README.md) | A simulation on the sphere: drainage, swirls, evaporation, your breath | Colours streaming down, the top thinning to black, popping |
| [Foam](foam/README.md) | Height and swirls, per film | Shared walls; light through many films |

## What to look for

- **The colour is the thickness.** In Static Film, *Show: Film thickness*
  next to the bubble: each band of colour is a band of thickness.
- **Black before it pops.** Static Film's *About to pop* preset: the top is
  black, not clear; it reflects almost nothing. In Draining Film, watch
  the top darken just before the bubble goes.
- **Softboxes make the colours.** Orbit: the colours show only where the
  film reflects the bright softbox or strip, because a film's colour is
  in the light it reflects.
- **Walls.** In Foam, the films between bubbles are seen through the outer
  ones; *Show: Films crossed* counts how many a ray passes.

## Further reading

- Cyril Isenberg, *The Science of Soap Films and Soap Bubbles* (1992).
- Eugene Hecht, *Optics* (5th ed.), chapter 9 (interference in thin films).
- Andrew S. Glassner, "Soap Bubbles", parts 1 and 2, IEEE Computer Graphics
  and Applications (2000–2001).
- Sadashige Ishida et al., "A Model for Soap Film Dynamics with Evolving
  Thickness", SIGGRAPH (2020).
