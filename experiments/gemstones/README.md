# Gemstones

Four different reasons a stone sparkles, each on a slow turntable in a
jeweller's light tent: a diamond's facets and dispersion, coloured stones
that absorb along the light's path, opal's diffracted flashes, and the
moving line of light in a cat's eye or a star sapphire.

## The problem

Gems are mostly clear minerals. What makes them look like gems is what
they do to light, and that differs from stone to stone:

- **Refraction and total internal reflection.** A stone with a high index
  of refraction (diamond: 2.42) traps light: inside, light meeting a facet
  at more than the critical angle (24° for diamond) is totally reflected.
  A good cut uses this to send light that enters the top back out of the
  top. **Dispersion** splits it into colours on the way ("fire").
- **Absorption.** Coloured stones absorb some wavelengths: a ruby's
  chromium absorbs green and blue. How deep the colour looks depends on how
  far light travels inside, which the cut decides.
- **Diffraction.** Opal is built of tiny silica spheres in ordered layers,
  a three-dimensional diffraction grating: each small region reflects one
  colour, towards one direction.
- **Scattering by inclusions.** Fine parallel needles inside a stone
  scatter light into a cone around themselves; polished into a dome, that
  becomes a sharp line of light (a cat's eye) or a star.

## The algorithms

All four share [`shared/gem.glsl`](shared/gem.glsl): the camera, a
turntable that turns the stone (rays are taken into the stone's own space),
the light tent (bright above, black velvet below, eight spotlights, and the
viewer's head as a dark patch), Fresnel's equations and the colour of a
wavelength. The cut stones share [`shared/facets.glsl`](shared/facets.glsl)
(cuts as intersections of facet planes); the domed ones
[`shared/dome.glsl`](shared/dome.glsl).

| Algorithm | Light | Look |
|-----------|-------|------|
| [Diamond](diamond/README.md) | Traced through 73 facets, once per wavelength | Brilliance, fire, scintillation; the cut's angles matter |
| [Coloured Stones](coloured-stones/README.md) | Traced through the facets with absorption | Ruby, emerald, sapphire: colour depth from path length |
| [Opal](opal/README.md) | Bragg diffraction by domains of stacked spheres | Patches of pure colour that flash as it turns |
| [Cat's Eye and Star](cats-eye-and-star/README.md) | Scattering by aligned needles under a dome | A line (or a six-rayed star) of light that slides across |

## What to look for

- **The cut.** Diamond, orbit to look straight down and try the presets:
  the ideal pavilion shows eight dark arrows, a shallow one a dark ring
  round a bright table ("fish-eye"), a deep one a dark centre ("nail
  head").
- **Fire.** Diamond with the turntable running: the spotlights' reflections
  flash in colours. *Glass imitation* has almost none.
- **Colour depth.** Coloured Stones, *Show: Distance travelled inside*: the
  colour is deepest where light goes far.
- **Play of colour.** Opal, *Black opal*: the dark body makes the
  diffracted colours vivid. Stop the turntable and orbit slowly: each patch
  changes colour with the angle.
- **The star.** Cat's Eye and Star with three sets of needles: three lines
  crossing at 60°. Switch to one set for a cat's eye; add a second light
  for "milk and honey".

## Further reading

- Marcel Tolkowsky, *Diamond Design* (1919): the round brilliant's
  proportions from ray optics.
- Thomas M. Moses et al., "A Foundation for Grading the Overall Cut
  Quality of Round Brilliant Cut Diamonds", *Gems & Gemology* (2004): the
  GIA's ray-traced study of brightness, fire and scintillation.
- J. V. Sanders, "Colour of Precious Opal", Nature (1964): the sphere
  lattice.
- Kurt Nassau, *The Physics and Chemistry of Color* (2nd ed., 2001).
