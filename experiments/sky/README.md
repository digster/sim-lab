# Sky and Atmosphere

Why the sky is blue, the sunset red and the twilight blue again, four ways:
a formula fitted to clear skies, sunlight scattered once on its way through
the air, lookup tables that add light scattered many times and ozone, and
ray-marched clouds lit through themselves.

## The problem

Sunlight crossing the atmosphere meets air molecules, aerosols (dust,
smoke, droplets) and a thin layer of ozone:

- **Molecules** scatter light in proportion to 1/λ⁴ (Rayleigh): blue about
  five times more than red. Look away from the sun and you see that
  scattered blue; look through a lot of air (the sun at the horizon) and
  the blue has been scattered out of the beam, leaving red.
- **Aerosols** scatter all colours nearly equally and mostly forwards
  (Mie): the white glow around the sun, and haze.
- **Ozone** absorbs orange and red. It hardly matters by day, but at
  twilight, when the sky overhead is lit by sunlight that has crossed
  hundreds of kilometres of ozone, it is what keeps the sky blue
  (Hulburt, 1953).

Light can scatter more than once, and that matters most where single
scattering is weak: near the horizon, in Earth's shadow, at twilight.

## The algorithms

All four share [`shared/atmosphere.glsl`](shared/atmosphere.glsl): the
planet (radius 6360 km, air 100 km deep), the coefficients for molecules,
aerosols (times *Haze*) and ozone (Hillaire 2020, after Bruneton and
Neyret 2008), the phase functions, the sun and its disk, the ground's
colour and the tone curve. The observer stands on the ground; only the
camera's direction matters (drag to look around).

| Algorithm | Light paths | Cost per pixel | Below the horizon |
|-----------|-------------|----------------|-------------------|
| [Preetham Analytic Sky](preetham/README.md) | None: a formula fitted to simulations | A few exponentials | No answer |
| [Single Scattering](single-scattering/README.md) | Scattered once; no ozone | 32 steps × 8 towards the sun | Earth's shadow; a murky twilight |
| [Multiple Scattering (Hillaire)](multiple-scattering/README.md) | Once, plus many times (from the second order); ozone | One lookup (three tables, one rebuilt each frame) | A blue twilight |
| [Volumetric Clouds](clouds/README.md) | Clouds: once plus an approximation of many; sky as Single Scattering, cheaper | 48 steps × 5 towards the sun, plus the sky | As Single Scattering |

## What to look for

- **Twilight** (*Twilight*: sun 4° below the horizon, exposure +3).
  Single Scattering: a dark olive sky over an orange band. Multiple
  Scattering: blue-violet overhead, pink and orange at the horizon. The
  difference is ozone. Preetham still shows a daytime glow at the horizon:
  the model holds the sun at the horizon, and only fades the sky out.
- **Golden hour** (*Golden hour*: 4° up): Single Scattering is
  teal-green overhead (no ozone to take out the green); Multiple
  Scattering stays blue.
- **Haze**: raise it, and the sky whitens and the sun's glow spreads;
  Preetham's turbidity follows it (T = 2 + 1.5 × haze).
- **Compare with linked cameras**: Single Scattering against Multiple
  Scattering with the sun near the horizon.

## Further reading

- Tomoyuki Nishita, Takao Sirai, Katsumi Tadamura and Eihachiro Nakamae,
  "Display of the Earth Taking into Account Atmospheric Scattering",
  SIGGRAPH (1993).
- A. J. Preetham, Peter Shirley and Brian Smits, "A Practical Analytic
  Model for Daylight", SIGGRAPH (1999).
- Eric Bruneton and Fabrice Neyret, "Precomputed Atmospheric Scattering",
  Computer Graphics Forum (2008).
- Sébastien Hillaire, "A Scalable and Production Ready Sky and Atmosphere
  Rendering Technique", Computer Graphics Forum (2020).
- E. O. Hulburt, "Explanation of the Brightness and Color of the Sky,
  Particularly the Twilight Sky", Journal of the Optical Society of America
  (1953).
- Andrew Schneider and Nathan Vos, "The Real-Time Volumetric Cloudscapes of
  Horizon: Zero Dawn", SIGGRAPH course (2015).
