# Mandelbrot Set

The set of complex numbers `c` for which iterating `z → z² + c` from
`z₀ = 0` stays bounded, drawn by *escape time* in a WGSL shader. Drag to
pan, scroll to zoom around the pointer.

## The idea

For each pixel, `c` is the point of the plane under it. Iterate:

```
z₀ = 0,   zₙ₊₁ = zₙ² + c
```

If `|zₙ|` ever exceeds 2, the orbit escapes to infinity and `c` is outside
the set. If it has not escaped after the iteration limit, call `c` inside.
Points outside are coloured by **how many steps** escaping took: points far
from the set leave at once, points close to its boundary linger.

Plain step counts give stepped bands. Escaping orbits grow like `|z|^(2ⁿ)`,
so `log₂(log|z|)` grows by exactly one per step; subtracting it gives a
continuous count

```
ν = n + 1 − log₂(log|zₙ|)
```

which removes the bands. A large escape radius (256 rather than 2) makes ν
smooth to within a fraction of a step.

The **distance estimate** measures how far a point is from the set. Carry
the derivative `dz/dc` along (`dz' = 2·z·dz + 1`); then

```
d ≈ ½ · |z| · ln|z| / |dz/dc|
```

is a lower bound on the distance to the set (Milnor and Thurston). Shading
by `d` in pixel units outlines filaments that are thinner than a pixel.

## How it works

Everything is in [`mandelbrot.wgsl`](mandelbrot.wgsl).

1. `fs_main` maps each pixel to `c` with `plane_point`, Sim Lab's 2D view
   (`[shader] plane` in the manifest: dragging pans, the wheel zooms
   around the pointer). With anti-aliasing on, it averages four samples on
   a rotated grid inside the pixel.
2. `iterate` first tests whether `c` is in the main cardioid or the
   period-2 bulb, the two largest parts of the interior, where nothing ever
   escapes: those pixels skip the loop entirely. Otherwise it iterates
   `z` and `dz` together and, on escape, returns ν and the distance `d`.
3. `shade` turns that into colour: *Smooth* uses ν on a log scale (so bands
   stay evenly spaced at any zoom), *Bands* uses whole counts, *Distance*
   lights pixels within a pixel or two of the set. `palette` is a cosine
   palette (`a + b·cos(2π(t + d))`), periodic so colour can cycle forever.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Iterations | The limit before a point counts as inside. Deeper zooms need more: too few and the boundary fills in. |
| Colouring | Smooth escape time, whole-count bands, or the distance estimate |
| Palette | Ocean, Fire or Electric |
| Colour density | How fast the palette cycles with the escape count |
| Anti-aliasing (4×) | Four samples per pixel; turn off for speed at high iteration counts |
| Inside colour | Points that never escaped |

Presets: *Quick look* (200 iterations, no anti-aliasing), *Deep detail*
(3000, anti-aliased), *Filaments* (distance colouring).

## What to look for

- **Seahorse valley**: the gap between the cardioid and the big bulb on
  its left (around −0.75 + 0.1i). Zoom in for spirals of spirals.
- **Mini-brots**: tiny copies of the whole set along the filaments, for
  example near −1.75 on the real axis.
- **Iterations matter more as you zoom.** At a view height of 0.001 the
  default 500 iterations start to fill the boundary in black; raise them.
- **Distance colouring** shows filaments the escape-time colouring hides,
  because it lights every pixel the set passes near, however thin.

## Limits

- 32-bit floats: below a view height of roughly 1e-4 neighbouring pixels
  get the same `c` and the image turns blocky. Deep zooms need double
  precision or perturbation theory (one high-precision reference orbit and
  small deltas from it), which shaders cannot do with plain `f32`.
- The cost per pixel grows with the iteration limit; anti-aliasing
  multiplies it by four.

## References

- Adrien Douady and John H. Hubbard, "Étude dynamique des polynômes
  complexes" (1984): the connectedness of the set and the external rays.
- John Milnor, *Dynamics in One Complex Variable*: the distance estimate.
- Inigo Quilez, [smooth iteration count](https://iquilezles.org/articles/msetsmooth/)
  and [cosine palettes](https://iquilezles.org/articles/palettes/).
