# Cat's Eye and Star

A line of light across a domed stone that slides as it moves (chatoyancy,
"cat's eye"), or three of them crossing in a six-rayed star (asterism).

## The idea

Some stones hold countless fine, parallel needles: hollow tubes or fibres
in chrysoberyl, needles of rutile ("silk") in sapphire and ruby, aligned
with the crystal. A thin fibre scatters light into a **cone** around its own
axis: the light leaves at the same angle to the fibre as it arrived
(Kajiya and Kay modelled hair the same way). So light from direction `L`
reaches the eye at `V`, via a fibre along `t`, only if

```
V·t = −L·t.
```

Cut flat, a stone would show that only from one viewing direction. Cut as a
**cabochon** (a smooth dome), the surface's tilt changes across the stone,
so the light and the view arrive inside bent by different amounts at each
point, and the condition holds along a line: a narrow bright band
perpendicular to the needles. That is the cat's eye. Sapphire's needles
grow in three directions at 60°, giving three bands crossing in a
six-rayed star.

## How it works

All in [`stone.frag`](stone.frag), with the dome in
[`../shared/dome.glsl`](../shared/dome.glsl):

1. Find the dome; reflect the studio off its polished surface.
2. Refract the view and each light into the stone (index 1.76).
3. For each set of needles (one or three, horizontal, 60° apart), add a
   glint `exp(−(V·t + L·t)² / 2w²)`, `w` being *Line width*.
4. The body colour, lit by the tent, dimmed a little by the silk; the
   glint in the silk's pale colour.

The lights for the glint are a key light almost straight above and,
optionally, a second one off to the side.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Needles | One set (cat's eye) or three (star) |
| Body colour | Blue sapphire, red ruby, honey chrysoberyl |
| Silk | How much light the needles scatter |
| Line width | How sharp the band is (finer, more parallel needles give a sharper eye) |
| Lights | One, or two for a split eye |
| Turntable | How fast it turns |

## What to look for

- **The star turns with the stone.** The needles turn with the crystal, so
  the star's rays rotate with the turntable.
- **The line slides.** Orbit: the bands move across the dome as your view
  changes, the eye "opening and closing" the way a cat's pupil does.
- **Two lights, two eyes.** *Milk and honey (two lights)*: with a second
  light the line doubles, one eye for each light. (Jewellers' "milk and
  honey" test uses two lights the same way; the milky and honey-coloured
  halves it shows in real stones are not modelled here.)
- **Seen from the side** the bands slide off the dome: stars are best seen
  from above, under a single light, as here.

## Limits

- The needles are a statistical glint, not individual fibres; no
  sparkle from single needles.
- No light is traced inside the stone: it scatters just under the surface.

## References

- James T. Kajiya and Timothy L. Kay, "Rendering Fur with Three Dimensional
  Textures", SIGGRAPH (1989): the cone of light around a fibre.
- Kurt Nassau, *The Physics and Chemistry of Color* (2nd ed., 2001).
- Gemological Institute of America, "Phenomenal gems" (chatoyancy and
  asterism).
