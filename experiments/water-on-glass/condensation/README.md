# Condensation

A fogged window you can wipe. The fog is remembered spot by spot, and how
it looks depends on how long ago that spot was last wiped.

## The idea

When warm, damp air meets glass colder than its dew point, water condenses
on the glass as droplets. They start far too small to see; at that size
they scatter light (as the droplets of a cloud do), so the glass turns
milky and the view through it soft and bright. Over time the droplets grow
by more condensation and by **coalescence**, neighbours touching and
merging. Large droplets become visible as tiny lenses, with clear glass
opening up between them, so old fog sparkles and is a little easier to see
through than young fog.

So the simulation only needs one number per spot of glass: the fog's
**age**, the time since it was last wiped. Everything about its look
follows from it:

- **density** rises from 0 to 1 over *Fog returns in* seconds;
- **coarseness** (droplet size) grows from half that time to four times it.

Wiping sets the age back to 0. The water the wipe collects goes to the
edge of the stroke, where it sits as a row of larger beads, and the stroke
itself is left with a thin film that dries in a few seconds.

## How it works

- [`fog.frag`](fog.frag), the buffer pass (a quarter of the pane's
  resolution): ages every spot by the frame time; under the pointer, while
  pressed, sets the age to 0 and the film to 1; just outside the brush,
  adds to the edge water (more where the fog was older and held more).
  It opens on long-fogged glass with a heart traced in it.
- [`image.frag`](image.frag): reads the buffer bilinearly, then draws
  droplets from two overlapping jittered grids whose cell size grows with
  coarseness (1.5 to 5 points), beads where edge water collected, faint
  streaks in a fresh film, and a haze that fades as droplets become
  visible. [`../shared/window.glsl`](../shared/window.glsl) turns that into
  the view of the street.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Wipe width | The brush's radius, as a share of the pane's height |
| Fog returns in | Seconds for wiped glass to fog over fully; droplets keep growing for four times as long |
| Refraction, Fog, Fog blur | As in the other algorithms |
| Show | The window, or the fog's age (black: just wiped; white: four times the regrow time or older) |

## What to look for

- **Wipe, then wait.** Drag across the glass. The stroke is clear at first
  (sharp street lights), with a dotted line of beads along its edges. Then
  it hazes over evenly, and later the haze turns into visible droplets.
- **Fast and slow fog.** *Bathroom mirror* fogs over in four seconds; *Cold
  morning* takes most of a minute.
- **Young versus old.** Wipe a stroke, wait a few seconds, wipe a second
  one across it: three ages side by side, each a different texture.

## Limits

- The droplets are drawn from the age, not simulated: they never run as
  drops do, however old the fog gets.
- No dew point or temperature: the fog always comes back at the same rate.

## References

- Daniel Beysens, "Dew nucleation and growth", Comptes Rendus Physique
  (2006).
- Daniel Beysens, "The formation of dew", Atmospheric Research (1995).
- Steven Worley, "A Cellular Texture Basis Function", SIGGRAPH (1996): the
  jittered-grid patterns the droplets are drawn from.
