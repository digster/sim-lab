# Heated Steel

A polished steel bar held in a torch at one end: temper colours first,
then glowing heat.

## The idea

**The temperature.** Heat flows along the bar from the torch and is lost
from its surface. In the steady state of such a "fin" the temperature
falls off exponentially with distance from the hot end:

```
T(x) = 20 °C + (hot − 20) · e^(−distance / falloff)
```

**Temper colours** (200–400 °C). Hot steel grows a thin film of iron oxide,
thicker the hotter it got. Light reflecting off the top of the film and off
the steel beneath interferes, as in a soap bubble: the film colours the
reflection pale straw near 220 °C, then bronze, purple and blue around
300 °C, then grey. Smiths read these colours to temper tools. Here the
film grows 0.45 nm per degree above 190 °C, with index 2.5 (iron oxide)
on steel; `thinFilm` in [`../shared/heat.glsl`](../shared/heat.glsl) is the
Airy formula over 16 wavelengths. Above about 450 °C the film becomes
thick, dark, rough scale.

**Glow** (from about 525 °C, the Draper point, where hot things start to
glow visibly in the dark). The bar emits as a body of emissivity 0.7
(oxidised steel) at its temperature, through `glow`: Planck's law, through
the colour matching functions.

The floor beneath is lit by the glowing part of the bar, each of eight
points along it treated as a small lamp.

## How it works

All in [`steel.frag`](steel.frag): the bar is a capsule found by sphere
tracing; `shadeBar` adds its reflection (thin-film colour times what the
workshop reflects, with a highlight) and its glow; `shadeFloor` sums the
bar's light on the floor.

Steel's reflectance comes from a real index of 6, which gives its 55% or
so; a metal's index is really complex, which also shifts the film's phase,
so the exact temperatures of the colours here are approximate.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Hot end | The torch end's temperature, 20–1600 °C |
| Falloff | How far along the bar the heat reaches |
| Exposure | Stops brighter or darker; which temperatures are in range |
| Show | The bar, or its temperature (black 20 °C, white 1600 °C) |

## What to look for

- **Two colour scales.** *Forging heat*: interference colours where the bar
  is a few hundred degrees, glow colours where it is hot.
- **Tempering.** *Tempering (no glow)*: only the temper colours, at the
  right end, with no glow anywhere: they need light to reflect.
- **The dark.** *In the dark* (700 °C at the hot end, +5 stops): the glow
  reaches much further along the bar than at 0 stops, where only the very
  end shows a dim red. Parts that look black at normal exposure glow in a
  dark forge.

## Limits

- A real index of refraction for steel; real metals are complex.
- The oxide grows with the temperature at this moment, not with the
  heating history (which, with time, sets real temper colours).
- No convection glow, sparks or flame.

## References

- Max Planck (1901), and Mitchell Charity's blackbody colour tables.
- Frank P. Incropera et al., *Fundamentals of Heat and Mass Transfer*,
  chapter 3 (extended surfaces: the fin equation).
- ASM Handbook, volume 4 (heat treating): temper colours.
