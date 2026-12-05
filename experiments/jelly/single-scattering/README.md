# Single Scattering

The jelly as what it is: a clear gel with tiny particles in it, a
participating medium. Ray-march through it, and at each step count the key
light that scatters once towards the eye.

## The idea

Inside a medium, light along a ray is dimmed by **extinction**
`σt = σa + σs` (absorbed, or scattered out of the ray) and brightened by
**in-scattering**: light from elsewhere that particles here turn into the
ray. Over a distance `d` a medium lets through `T(d) = e^(−σt d)`
(Beer-Lambert), per colour channel.

The **single scattering approximation** counts in-scattered light that
came straight from a light source, scattered once:

```
L = Σ  T(eye → x) · σs · p(θ) · E_key · T(x → light) · Δs   +   T(eye → exit) · L_behind
     steps x across the jelly
```

- `p(θ)` is the **phase function**: how scattered light spreads around its
  old direction. **Henyey-Greenstein** has one parameter, the anisotropy
  `g`: 0 scatters evenly in every direction, `g > 0` mostly forwards (as
  particles larger than the wavelength do), `g < 0` backwards.
- `T(x → light)` is the shadow inside the jelly: how much key light
  survives the jelly between `x` and the surface towards the light.
- `L_behind` is what the refracted ray sees when it leaves: the plate, the
  table, the window.

## How it works

All in [`jelly.frag`](jelly.frag), with the medium's coefficients and the
tracers in [`../shared/scene.glsl`](../shared/scene.glsl):

1. Fresnel reflection at the front; the rest refracts in (index 1.35:
   gelatin is mostly water).
2. Trace across the jelly along the refracted ray and split it into *March
   steps* equal steps. At each step, trace towards the key light
   (`traceInside`) for `T(x → light)`, add the key light scattered towards
   the eye, plus a rough share of the room's light (not traced: dimmed as
   if by a third of a unit of jelly). Each step's contribution is
   integrated exactly for a constant source, `(1 − e^(−σt Δs)) / σt`.
3. At the far side, refract out and add the scene behind, dimmed by the
   transmittance across.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Fluted mould, cube or dome |
| Colour, Colour density | Absorption: `σa = −ln(colour) · density`, so the colour is what a unit of jelly lets through at density 1 |
| Cloudiness | Scattering, grey: `σs = 12 · cloudiness²` per unit |
| Anisotropy (g) | −0.5 (backwards) to 0.9 (strongly forwards) |
| March steps | Samples across the jelly; fewer is faster and banded |
| Show | Everything, the scattered light only, or what is seen through only |

## What to look for

- **It glows from inside.** With the default (strawberry, a little
  cloudy), the side towards the light is bright where key light scatters
  in, the core deep red, the plate visible through it.
- **Forward scattering.** Raise the anisotropy: the jelly brightens when
  you look towards the key light and darkens from the side.
- **Where it fails.** *Milk pudding*: grey and dark. Most light in milk
  scatters many times before it leaves, and this model counts only once.
  Compare with [Random Walk](../random-walk/README.md); in the middle of
  the jelly we measured 0.07 against 0.49 in display values.
- **Banding.** Drop *March steps* to 4 to see the steps.

## Limits

- One scattering only; the room's light is a guess, not traced.
- Light from the key is not refracted where it enters; its path is a
  straight line from the surface.
- One exit for the view ray: light totally reflected at the far side is
  dropped.

## References

- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), chapter 11, "Volume Scattering".
- L. G. Henyey and J. L. Greenstein, "Diffuse radiation in the Galaxy",
  Astrophysical Journal (1941).
- Sébastien Hillaire, "Physically Based and Unified Volumetric Rendering in
  Frostbite", SIGGRAPH course (2015): the step integral.
