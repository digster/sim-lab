# Multiple Scattering (Hillaire)

The production method: Sébastien Hillaire's sky (2020), used in Unreal
Engine. Three small lookup tables, two of them computed once, and one
lookup per pixel; light scattered many times, and ozone, included.

## The idea

Single scattering leaves out light that bounces more than once, which is
most of the light in Earth's shadow and at twilight. Computing every order
of scattering properly is expensive (Bruneton and Neyret precompute 4D
tables). Hillaire's observation: after a couple of bounces, light in the
atmosphere is spread almost evenly in direction, and from a point, the
light coming back after one more bounce is a fixed fraction f of what came
in. So all the higher orders together are a geometric series,

    L₂ + L₂ f + L₂ f² + … = L₂ / (1 − f),

and both L₂ (light arriving after two scatterings) and f can be found by
looking in a handful of directions from each point.

## How it works

Three buffers (indexing and reading in [`tables.glsl`](tables.glsl)):

1. **Transmittance** ([`transmittance.frag`](transmittance.frag), 256×64,
   worked out once): how much sunlight survives from a point at height h,
   looking at a given angle, to space. 40 steps summing the extinction of
   air, aerosols and ozone.
2. **Multiple scattering** ([`multiscatter.frag`](multiscatter.frag), 32×32,
   worked out once): for each height and sun angle, look in 64 directions;
   along each, add sunlight scattered once (from table 1) with an even
   phase function, plus sunlight off the ground (*Ground albedo*): that is
   L₂; and add the fraction f of evenly arriving light the same path would
   send back. Store Ψ = L₂ / (1 − f).
3. **Sky view** ([`skyview.frag`](skyview.frag), 192×108, every frame):
   the sky's radiance from the observer, by azimuth from the sun and
   elevation (rows packed towards the horizon, where the sky changes
   fastest). 30 steps along each view ray adding single scattering (sun
   transmittance from table 1, the real phase functions) and multiple
   scattering (Ψ from table 2 times the scattering coefficient).

The image ([`hillaire.frag`](hillaire.frag)) reads table 3 in each pixel's
direction and adds the sun's disk and the ground. Tables 1 and 2 are
rebuilt when *Haze* or *Ground albedo* change.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sun elevation, Sun azimuth | Where the sun is |
| Haze | Aerosols (rebuilds the tables) |
| Ground albedo | How much light the ground sends back into the sky (rebuilds table 2; the ground is drawn in the shared colour) |
| Exposure | Brightness, in stops |

## What to look for

- **The blue twilight.** *Twilight*: blue-violet overhead, pink then
  orange near the horizon. Ozone absorbs the orange and red out of the
  sunlight that lights the high sky, which crosses hundreds of kilometres
  of the ozone layer. Single Scattering, without ozone, is olive grey.
- **A bluer sky, a whiter horizon.** Compare with Single Scattering at the
  defaults: the sky away from the sun is a little lighter and bluer
  (measured: its display blue 199 against 178), and the horizon white
  where Single Scattering's is yellowish, from light scattered more than
  once.
- **Ground albedo**: raise it from grass (0.1) to snow (0.9): the whole
  sky lightens a little with light bounced off the ground (measured: the
  upper sky's display values rise by 3–11%, most in red, at the default
  sun).

## Limits

- The lookup tables trade accuracy for speed: the sky-view table is coarse
  (192×108), so the sun's glow is slightly blurred.
- The even-direction assumption for higher orders is an approximation;
  Hillaire reports it close to reference renders for Earth-like skies.
- The ground is a smooth sphere; aerial perspective over the ground is
  approximated.

## References

- Sébastien Hillaire, "A Scalable and Production Ready Sky and Atmosphere
  Rendering Technique", Computer Graphics Forum (2020).
- Eric Bruneton and Fabrice Neyret, "Precomputed Atmospheric Scattering",
  Computer Graphics Forum (2008).
- E. O. Hulburt, "Explanation of the Brightness and Color of the Sky,
  Particularly the Twilight Sky", Journal of the Optical Society of America
  (1953).
