# Volumetric Clouds

A layer of cumulus from 1.5 to 4 km up, made of 3D noise, ray marched and
lit by the sun through the cloud itself. The way games such as *Horizon
Zero Dawn* draw their skies.

## The idea

Clouds are water droplets. They absorb almost nothing and scatter almost
everything, and they scatter it strongly forwards: the bright, silver edge
of a cloud with the sun behind it. A cloud is a volume whose density varies
from place to place, so it is drawn by **ray marching**: step along the
view ray through the cloud layer, and at each step add the light that
scatters towards the eye, dimmed by the cloud already in front.

## How it works

[`clouds.frag`](clouds.frag), per pixel:

1. **Density**: five octaves of 3D value noise, drifting with the *Wind*,
   cut at a threshold that leaves about *Coverage* of the sky cloudy, and
   shaped by height so bases are flat and tops rounded; times *Density*.
2. **March** 48 steps through the layer (up to 25 km of it, starting at a
   random offset so the steps do not show as bands).
3. **Light at each step**: march 5 steps towards the sun to find how much
   cloud the sunlight crossed (optical depth d), then:
   - **Beer-Lambert**: sunlight falls as e^(−d);
   - **multiple scattering**, approximated (Wrenninge et al. 2013) by
     adding fainter copies with less attenuation and a less forward phase
     function: Σ 0.5ᵏ e^(−0.5ᵏ d) phase(0.5ᵏ g), k = 0, 1, 2. Without
     it the cores of thick clouds came out navy-dark;
   - the **powder** term (Schneider and Vos, 2015), 1 − e^(−2d): the
     sunlit edges of a cloud are a little darker, because light there has
     not yet scattered towards you;
   - a **two-lobed Henyey-Greenstein** phase function: strongly forward
     (g = 0.7) with some backward light;
   - **ambient** light from the sky overhead, more at cloud tops.
4. **Over the sky**: the sky behind (a cheaper version of Single
   Scattering) is dimmed by the cloud's transmittance and the cloud's light
   added; distant clouds fade into the haze; the sun's disk shows through
   thin cloud.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sun elevation, Sun azimuth, Haze, Exposure | As in the other algorithms |
| Coverage | How much of the sky is cloud |
| Density | How opaque the cloud is |
| Wind | Drift speed (m/s) |

## What to look for

- **Silver linings**: put the sun behind a cloud (*Sun azimuth*, *Sun
  elevation*): its edges light up.
- **Golden hour**: the clouds turn gold, lit by sunlight that has crossed
  the whole atmosphere.
- **Dark bases**: cloud undersides are greyer than their tops.
- **Coverage**: from a few fair-weather puffs to nearly overcast.

## Limits

- One noise, no wind shear and no cloud types: real skies mix cumulus,
  stratus and cirrus.
- The layer is flat (the Earth's curvature ignored over 25 km), and the
  view is cut off at the horizon, where clouds are only haze.
- 48 × 5 steps of noise per pixel: the heaviest algorithm here.

## References

- Andrew Schneider and Nathan Vos, "The Real-Time Volumetric Cloudscapes of
  Horizon: Zero Dawn", SIGGRAPH course (2015).
- Magnus Wrenninge, Chris Kulla and Viktor Lundqvist, "Oz: The Great and
  Volumetric", SIGGRAPH talk (2013): the multiple-scattering approximation.
- Sébastien Hillaire, "Physically Based Sky, Atmosphere and Cloud
  Rendering in Frostbite", SIGGRAPH course (2016).
