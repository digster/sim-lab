# Coloured Stones

Ruby, emerald, sapphire, amethyst: the same faceted tracing as the
diamond, with each stone's colour coming from what it absorbs along the
light's path.

## The idea

A coloured stone's colour comes from traces of other elements: chromium in
ruby and emerald, iron and titanium in blue sapphire. They absorb some
wavelengths. By **Beer-Lambert**, light travelling a distance `d` through
the stone keeps

```
T = e^(−σ d),        σ = −ln(tint) · density       per colour channel
```

so *Colour* is what one unit of stone lets through at density 1. Because
the absorption grows with distance, the cut decides the colour you see:
light that bounces round the stone for a long way comes out deep, light
that finds a short way out looks pale.

Coloured stones are often given **step cuts** (the emerald cut): long
rectangular facets in steps, like a staircase, which show broad flashes
and give long views into the stone ("hall of mirrors"). Their weakness is
the **window**: a part of the table you see straight through, out of the
bottom.

Dispersion is left out: coloured stones disperse less than diamond, and
their body colour hides what remains.

## How it works

[`gem.frag`](gem.frag) is the diamond's tracing (`traceStone` in
[`../shared/facets.glsl`](../shared/facets.glsl)) with one path per pixel in
RGB and the absorption above. The emerald cut's planes: a rectangle with
cut corners, three crown steps at 50°, 35° and 20°, three pavilion steps
from steep to shallow down to a keel. *Show: Distance travelled inside*
follows the main path to its first exit and shows its length.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cut | Round brilliant or emerald cut |
| Pavilion angle | Steeper or shallower pavilion |
| Index of refraction | Ruby and sapphire 1.77, emerald and aquamarine 1.58, amethyst and citrine 1.55 |
| Colour, Colour density | What one unit lets through, and how strongly |
| Internal bounces | Light followed inside |
| Turntable | How fast it turns |
| Show | The stone, or the distance light travels inside (white: 4 units or more) |

## What to look for

- **Deep and pale.** In *Ruby*, the bright red facets are where light has
  bounced across the stone; the pale ones are reflections and short paths.
  *Show: Distance travelled inside* shows the same pattern.
- **The step cut's window.** *Emerald* (step cut): the middle of the table
  shows a large grey area you see straight through to the dark velvet
  below; the colour is round the edges, in the steps.
- **Lower index, less sparkle.** Compare *Emerald* (1.58) with *Ruby* (1.77)
  in the same cut: the critical angle grows from 34° to 39° as the index
  falls, so less light is trapped and returned.

## Limits

- Colour is RGB absorption; real stones change colour under different
  lights (alexandrite) and with direction (pleochroism), which this leaves
  out.
- No inclusions, no dispersion.

## References

- Kurt Nassau, *The Physics and Chemistry of Color* (2nd ed., 2001),
  chapters on transition-metal colours.
- Gemological Institute of America, gem reference guides (indices and
  colour causes).
