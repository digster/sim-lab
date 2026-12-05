# Ray-Traced Glass

Follow the light through the object: in at the front, across, and out at
the back, or round and round inside when it cannot get out.

## The idea

At a boundary between two clear materials, light splits in two:

- a reflected part, the fraction `F` given by **Fresnel's equations**. For
  unpolarised light, `F` is the average of the two polarisations,

  ```
  rs = (n₁ cos θi − n₂ cos θt) / (n₁ cos θi + n₂ cos θt)
  rp = (n₂ cos θi − n₁ cos θt) / (n₂ cos θi + n₁ cos θt)
  F  = (rs² + rp²) / 2
  ```

- a transmitted part, `1 − F`, bent by **Snell's law**,
  `n₁ sin θi = n₂ sin θt`.

Going from glass into air, `sin θt` would exceed 1 beyond the **critical
angle** (`sin θc = 1/n`: 41.8° for n = 1.5, 24.4° for diamond). Then
nothing leaves: **total internal reflection**, `F = 1`.

Inside, the light dims with the distance `d` it travels, by
**Beer-Lambert**: `T = tint^(density · d)` per colour channel.

## How it works

All in [`glass.frag`](glass.frag), with the tracers and `fresnel` in
[`../shared/scene.glsl`](../shared/scene.glsl). The full answer is a tree
(every surface splits the light in two), and GLSL has no recursion, so the
shader follows one branch and collects the others as it goes:

1. At the front: add `F ×` the scene seen in the mirror direction, and go
   in with `through = 1 − F`, bent by `refract`.
2. Up to *Internal bounces* times: trace inside to the back surface
   (`traceInside`, sphere tracing on the negated distance), multiply
   `through` by the absorption over that distance, then add
   `through × (1 − F) ×` the scene seen along the ray that leaves, and
   carry on inside with `through × F` in the reflected direction. Past the
   critical angle `F = 1`: nothing leaves, everything carries on.
3. Light still inside after the last bounce is dropped.

The only approximation in the optics is the cut-off: light that leaves the
glass is looked up in the scene but never comes back to it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | Sphere, rounded cube, torus or prism |
| Index of refraction | 1.33 water, 1.5 glass, 2.42 diamond |
| Tint, Tint density | Colour let through per unit of distance, and how strongly |
| Internal bounces | How many times light is followed across the inside |
| Show | Everything, the front reflection only, what comes through the glass only, or the light still trapped inside after the last bounce (log scale: each grey step is half) |

## What to look for

- **Upside down.** Through the sphere the floor and the strip lights are
  inverted and small: rays cross over inside, as in a lens.
- **Rims.** At the edge of the sphere the front reflection takes over
  (Fresnel) and the transmitted picture is squeezed into a thin band.
- **Thickness shows as depth of colour.** *Green bottle* or *Amber*: dark
  in the middle, pale at the rim, where the path through is short.
- **Bounces matter for some shapes only.** On the sphere, going from 1 to
  16 bounces changes almost nothing: inside a sphere the light always meets
  the surface at the angle it entered at, so it never reaches the critical
  angle and most of it leaves at the first try. On the Prism and the cube's
  rounded edges, light is trapped and comes out only after several
  bounces: watch those parts brighten as you raise the count, and see them
  with *Show: Light trapped inside*.
- **Diamond.** Its high index (critical angle 24°) traps far more light.
  Compare *Diamond* with *Window glass* on the Prism.

## Limits

- One index of refraction for every colour: no rainbow edges (see
  [Dispersion](../dispersion/README.md)).
- Perfectly smooth surfaces (see [Frosted Glass](../frosted/README.md)).
- No caustics: the floor is lit as if the light passed straight through the
  glass, tinted; real glass gathers it into bright patterns.
- The shapes are distance fields traced with a small tolerance; at very
  grazing angles a ray can slip along a surface.

## References

- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), section 9.3, "Specular Reflection and Transmission".
- Eugene Hecht, *Optics* (5th ed.), sections 4.6–4.7.
- Turner Whitted, "An Improved Illumination Model for Shaded Display",
  Communications of the ACM (1980): recursive ray tracing.
- Inigo Quilez, [distance functions](https://iquilezles.org/articles/distfunctions/): the shapes.
