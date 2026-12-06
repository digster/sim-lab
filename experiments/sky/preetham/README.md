# Preetham Analytic Sky

A formula fitted to a physically based simulation of clear skies: the sky
for a few exponentials per pixel. For years it was the standard sky in
games and renderers.

## The idea

Preetham, Shirley and Smits (1999) simulated clear skies for many sun
positions and amounts of haze, then fitted a formula to the results. The
sky's brightness Y and colour (x, y in the CIE xyY space) each follow the
**Perez distribution**, a function first fitted to measured skies:

    F(θ, γ) = (1 + A e^(B / cos θ)) · (1 + C e^(Dγ) + E cos² γ)

with θ the view's angle from the zenith and γ its angle from the sun. The
first factor brightens the sky towards the horizon; the second adds the
glow around the sun (e^(Dγ)) and the brightening opposite it (cos² γ).
Each of Y, x, y is its value at the zenith times F(θ, γ) / F(0, θs).

The five coefficients A to E are linear in the **turbidity** T (2 very
clear, 3 clear, 6 hazy, 10 thick haze), and the zenith values are
polynomials in T and the sun's zenith angle θs: all from the paper's
appendix, in [`preetham.frag`](preetham.frag). Here the shared *Haze*
sets T = 2 + 1.5 × haze (3.5 by default). The xyY result is converted to
XYZ and then to linear sRGB.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sun elevation, Sun azimuth | Where the sun is |
| Haze | Sets the turbidity |
| Exposure | Brightness, in stops |

## What to look for

- **Cheap and plausible by day.** At the defaults it gives the glow round
  the sun and the brighter horizon, for almost no work.
- **Paler than the physical skies.** Compare with Single Scattering at
  the same settings: Preetham's sky is greyer and less saturated, its
  horizon yellower.
- **No night.** Below the horizon (*Twilight*) the model has no answer.
  The sun is held at the horizon and the sky faded out by elevation; the
  colours are those of sunset, not of twilight.

## Limits

- Only for the sun above the horizon, and only clear skies.
- Compared with measured skies, the fit shows sizeable errors (Zotti et
  al. 2007); later fits (Hošek and Wilkie, 2012) replaced it.
- The sun's colour here is a rough air-mass estimate, not part of the
  model.

## References

- A. J. Preetham, Peter Shirley and Brian Smits, "A Practical Analytic
  Model for Daylight", SIGGRAPH (1999).
- R. Perez, R. Seals and J. Michalsky, "All-Weather Model for Sky
  Luminance Distribution", Solar Energy (1993).
- Georg Zotti, Alexander Wilkie and Werner Purgathofer, "A Critical Review
  of the Preetham Skylight Model", WSCG (2007).
- Lukáš Hošek and Alexander Wilkie, "An Analytic Model for Full Spectral
  Sky-Dome Radiance", SIGGRAPH (2012).
