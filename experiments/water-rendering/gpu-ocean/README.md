# GPU Ocean

A sea in the wind, computed and drawn on the graphics card: orbit it, dive
under it, pull about the things that float on it.

## The idea

A windy sea is thousands of waves at once, each with its own length,
direction and speed. Oceanographers measure how the energy is shared among
them (the **spectrum**); give each wave a random size from that spectrum and
a random phase, and their sum looks like the sea (Tessendorf, 2001). Summing
65,536 waves at 65,536 points would take four thousand million steps. A
**fast Fourier transform** does it in sixteen passes over a picture, and a
graphics card does each pass at once.

[FFT Ocean](../fft-ocean/README.md) does the same sum on the CPU, seen from
straight above. This one is a place.

## How it works

1. **The spectrum** ([`spectrum.ts`](spectrum.ts)): JONSWAP, from the wind's
   speed and how far it has blown, spread about the wind as cos⁴. Two tiles,
   240 m and 27 m across, share the waves between them, so the pattern takes
   long to repeat and ripples are still sharp up close.
2. **Every frame** ([`shaders.ts`](shaders.ts)): turn each wave to its phase
   (`ω = √(g k)`, long waves run faster), then eight Stockham passes along x
   and eight along y. Height, sideways motion, slopes and their derivatives
   are eight real fields packed into four complex ones.
3. **Pinched crests.** Water in a wave moves in circles, so points also slide
   sideways towards the crests, which sharpens them. The **Jacobian** of that
   motion says how much the surface is squeezed; where it falls too far, the
   crest has folded over. That is a breaking wave, and foam appears there and
   fades over a few seconds.
4. **Drawing**: rings of triangles round the camera, fine near it and coarse
   at the horizon. The surface is a mirror at a glance and a window straight
   down (Fresnel), with the sun's glitter spread by the ripples too small to
   see, and light shining through thin crests.
5. **Under water**, decided pixel by pixel from what is just in front of the
   lens: the surface from below, with **Snell's window** (all the sky is
   squeezed into a circle 97° wide; outside it the surface mirrors the deep);
   red light lost first; and light gathered by the waves above into shafts
   and a net on the sea bed.
6. **Floating things** ([`floats.ts`](floats.ts)): each is a few dozen small
   lumps. A lump under water is pushed up by the water it displaces and
   dragged along by the water's motion. The CPU knows where the water is from
   the tile's 64 × 64 longest waves, transformed on its own.

## Parameters and controls

| | |
|---|---|
| Wind, Open water upwind | The sea state: 11 m/s over 80 km gives waves of about 2 m |
| Pinch of the crests | 0 is round swell; past 1.3 crests loop |
| Crests break below | How far the surface may be squeezed before it foams |
| Foam, Sun, Exposure, Speed of time | |
| Murkiness, Sea bed | For diving |
| Start under water | Moves the camera down |
| Drag | Looks round; below the horizon it dives |
| Drag a boat, buoy or crate | Pulls it about |
| Click the water | Drops a crate |

## What to look for

- **Long and short waves part.** Slow time down: the big ones slide through
  the ripples.
- **Foam sits on the front of crests** and is left behind as streaks.
- **Under water, look straight up** at Snell's window, then tip towards the
  horizon and watch the sky close.
- **The boat pitches, the buoy bobs.** The boat is longer than the small
  waves and averages them out; nothing in the code tells it to.

## Limits

- The surface is one sheet: no curling breaker, no spray (see [Breaking
  Waves](../breaking-waves/README.md)).
- Floating things do not disturb the water, and miss waves shorter than about
  8 m.
- Deep water: the bed is only drawn, and does not slow the waves.

## References

- Jerry Tessendorf, "Simulating Ocean Water", SIGGRAPH course (2001).
- Klaus Hasselmann et al., "Measurements of wind-wave growth and swell decay
  during the Joint North Sea Wave Project (JONSWAP)" (1973).
- Christopher Horvath, "Empirical directional wave spectra for computer
  graphics", DigiPro (2015).
- Eric Bruneton, Fabrice Neyret and Nicolas Holzschuch, "Real-time Realistic
  Ocean Lighting using Seamless Transitions from Geometry to BRDF",
  Eurographics (2010).
