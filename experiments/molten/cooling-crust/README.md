# Cooling Crust

The surface of a lava lake: a skin of dark rock that keeps breaking into
plates, with molten rock glowing in the cracks. Worked out from position
and time; nothing is simulated.

## The idea

Molten basalt is about 1150 °C. Its surface loses heat fastest and freezes
into a crust of dark rock within seconds, while the interior stays molten.
Currents keep pulling the crust apart: where plates separate, the hot
interior shows, glows, and starts freezing over in its turn.

So a point's temperature depends on how far it is from the nearest crack:
the core temperature in a crack, falling off over the crust's thickness to
the plate's surface temperature, which is lower the older the plate is.

## How it works

All in [`lava.frag`](lava.frag):

- **Plates**: cells of a Voronoi pattern, in coordinates that drift with
  the flow and are warped by noise so plates are irregular; plate centres
  jostle a little over time. `crack` returns the distance to the nearest
  border.
- **Temperature**: `core` in a crack, blending to the plate's surface
  temperature (600 to 900 °C below the core, by the plate's age) over a
  distance set by *Crust thickness*, with fine noise in the skin.
- **Colour**: the blackbody glow at that temperature (emissivity 0.9),
  plus dark basalt lit faintly by the night sky. The plates rise a little
  away from the cracks, which gives their shading.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Molten core | The cracks' temperature: basalt about 1150 °C, cooler lavas less |
| Crust thickness | How far from a crack the temperature falls to the crust's |
| Flow speed | How fast the plates drift and age |
| Exposure | Which temperatures land in range (−5 stops by default) |
| Show | The lava, or its temperature (black 400 °C, white 1300 °C) |

## What to look for

- **Glow falls off steeply.** The cracks are bright, and a short way into
  the crust the glow is gone: the visible light falls far faster than the
  temperature.
- **Thin and thick crust.** *Fresh, thin crust* glows over wide bands;
  *Old, thick crust* only along hairline cracks.
- **Cooler lava.** *Cooler (andesite)*: 950 °C cracks are orange-red, not
  yellow.

## Limits

- No simulation: plates do not really pull apart or collide, and cracks
  do not freeze over.
- One layer: no gas bubbles, no spatter, no flowing ropes (pahoehoe).

## References

- Harry Pinkerton and R. S. J. Sparks, "Field measurements of the rheology
  of lava", Nature (1978).
- Steven Worley, "A Cellular Texture Basis Function", SIGGRAPH (1996).
