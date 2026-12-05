# Molten Rock and Metal

Light that a material makes itself. A steel bar heated at one end, lava
whose skin breaks into glowing cracks, and lava flowing down a valley,
cooling and crusting over as it goes.

## The problem

Everything warm gives off light; most of it is infrared until things get
very hot. A perfect emitter (a **blackbody**) at temperature `T` sends out,
at each wavelength, the amount given by **Planck's law**; real surfaces send
a fraction of it, their **emissivity**. Seen through the eye's colour
matching functions, a blackbody's light is dull red around 800 K, orange
around 1300 K, yellow-white around 2000 K, and bluish-white far above that.

Its brightness changes far more than its colour: with the curves used
here, a blackbody at 2000 K is about 60 million times brighter in visible
light than one at 800 K. So a picture of hot material has to clip its
hottest parts, as a photograph does: every algorithm here has an
*Exposure* (in stops) that chooses which temperatures land in range.

The interesting part is where the temperature comes from: heat flowing
along a bar, a crust cooling over molten rock, lava cooling as it flows.

## The algorithms

All three share [`shared/heat.glsl`](shared/heat.glsl): Planck's law
summed over 16 wavelengths through the CIE colour matching functions
(`glow`, normalised so a 1000 K blackbody has luminance 1), thin-film
interference (`thinFilm`, for temper colours), a dim workshop and the
tone mapping.

| Algorithm | Temperature from | Shows |
|-----------|------------------|-------|
| [Heated Steel](heated-steel/README.md) | Steady heat flow along a bar | Temper colours, then the glow sequence from dull red to white |
| [Cooling Crust](cooling-crust/README.md) | Distance to cracks between drifting crust plates | A lava lake's skin breaking up |
| [Flowing Lava](flowing-lava/README.md) | A simulation: lava flowing, mixing and cooling | Flows, crusts, breakouts; a 3D surface drawn from the simulation |

## What to look for

- **The colour scale.** Heated Steel at *Forging heat*: from the cold end,
  steel, straw, purple, blue, grey scale, then dull red, cherry, orange,
  yellow and clipped white at the torch.
- **Exposure is a choice.** *In the dark* (700 °C, +5 stops): raising the
  exposure makes the dull red glow reach much further along the bar, as in
  a dark forge.
- **Cracks are hottest.** Cooling Crust with *Show: Temperature*.
- **Cooling stops lava.** In Flowing Lava the front and edges cool first
  and stiffen, so the flow builds banks and spreads in lobes; turn *Cooling*
  down for a runny flow, up for a stiff one.

## Further reading

- Max Planck, "On the Law of Distribution of Energy in the Normal
  Spectrum", Annalen der Physik (1901).
- Mitchell Charity, [What color is a blackbody?](http://www.vendian.org/mncharity/dir3/blackbody/), with its tables.
- Harry Pinkerton and R. S. J. Sparks, "Field measurements of the rheology
  of lava", Nature (1978).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), section 12.1.1, "Blackbody Emitters".
