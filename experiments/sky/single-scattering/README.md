# Single Scattering

Sunlight scattered once on its way to the eye, integrated along every
view ray: the method of Nishita et al. (1993). Blue overhead, a white glow
round the sun, red at sunset, and Earth's shadow rising in the east after
it.

## The idea

Look along a ray from the eye. At each point p on it, sunlight arrives,
dimmed by the air between the sun and p; a fraction of it is scattered
towards the eye (by molecules, with the Rayleigh phase function, and by
aerosols, with the forward-peaked Mie one); and that is dimmed again on its
way from p to the eye. Add it up along the ray:

    L = Σ_p T(eye ↔ p) · [σR(p) PR(θ) + σM(p) PM(θ)] · T(p ↔ sun) · E_sun · Δs

T is transmittance, e^(−τ), with τ the optical depth: the extinction
coefficient (scattering plus absorption) summed along the path. Both
coefficients fall off with height, as e^(−h / 8 km) for air and
e^(−h / 1.2 km) for aerosols.

## How it works

[`nishita.frag`](nishita.frag), per pixel: 32 steps along the view ray to
the top of the atmosphere (or the ground), and at each, 8 steps towards the
sun to find T(p ↔ sun). If the Earth blocks the way to the sun, that point
gets no sunlight: the source of Earth's shadow. The ground, where the ray
meets it, is lit by the sun through the air and seen through the air
in front of it.

Left out, as in Nishita's paper: **ozone** (no absorption) and light
scattered **more than once**.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sun elevation, Sun azimuth | Where the sun is |
| Haze | Aerosols, relative to a clear day |
| Exposure | Brightness, in stops |

## What to look for

- **The blue gradient.** The sky is deepest blue high up and pales towards
  the horizon, where the line of sight crosses much more air.
- **Sunset.** *Golden hour*: the sun's light has crossed so much air that
  the blue is gone; the sky near it turns gold and orange.
- **A green cast**, at *Golden hour*: overhead the sky is teal rather than
  blue. Multiple Scattering, with ozone, is not.
- **Twilight without ozone.** *Twilight*: the sky overhead is a dark olive
  grey over an orange band. Real twilight is blue overhead; compare with
  Multiple Scattering.

## Limits

- One bounce only: the sky in Earth's shadow, and the horizon, are too dark.
- No ozone.
- 32 × 8 samples per pixel: brute force, every frame.

## References

- Tomoyuki Nishita, Takao Sirai, Katsumi Tadamura and Eihachiro Nakamae,
  "Display of the Earth Taking into Account Atmospheric Scattering",
  SIGGRAPH (1993).
- Gustav Bodare and Edvard Sandberg, "Efficient and Dynamic Atmospheric
  Scattering", master's thesis, Chalmers University of Technology (2014).
