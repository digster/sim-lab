# Fractals

Shapes with detail at every scale, all grown from one tiny rule: square a
number and add a constant.

## The problem

Take a complex number `c` and the map `z → z² + c`. Start from some `z₀` and
apply the map again and again. Either the numbers stay small forever (the
orbit is *bounded*), or they eventually grow without limit (the orbit
*escapes*; once `|z| > 2` it always does). That yes-or-no question, asked
for every point of the plane, draws some of the most intricate shapes known.
Their boundaries never simplify however far you zoom.

There are two ways to ask it:

- Fix the start at `z₀ = 0` and vary `c`: the set of `c` that stay bounded
  is the **Mandelbrot set**.
- Fix `c` and vary the start `z₀`: the set of starts that stay bounded is
  the **Julia set** of that `c`.

The Mandelbrot set is a map of all the Julia sets: when `c` lies inside it,
the Julia set of `c` is one connected piece; when `c` lies outside, it
shatters into dust.

## The algorithms

| Algorithm | Runtime | What it shows | How | Good at | Weak at |
|-----------|---------|---------------|-----|---------|---------|
| [Mandelbrot Set](mandelbrot/README.md) | WGSL shader, plane view | Which `c` stay bounded | Escape time per pixel, smoothed; distance estimate | Zooming into detail by hand | 32-bit floats blur below a view height of ~1e-4 |
| [Julia Sets](julia-set/README.md) | GLSL shader, plane view | Which starts stay bounded, for one `c` | Escape time with an orbit trap inside; inset shows `c` in the Mandelbrot set | Seeing how the shape depends on `c` | Same precision limit |
| [Mandelbulb](mandelbulb/README.md) | GLSL shader, orbit camera | A 3D analogue (powers in spherical coordinates) | Sphere tracing by a distance estimate | A 3D fractal at interactive rates | Not a true 3D extension of complex numbers; heavy at high power |
| [Buddhabrot](buddhabrot/README.md) | Python program, still image | Where escaping orbits go | Random sampling; a histogram of visited points | A probabilistic view of the same map | Takes seconds to minutes to converge; noisy early |

## What to look for

- **Self-similarity, but not exactly.** Zoom into the Mandelbrot set's
  filaments: small copies of the whole set appear everywhere, each slightly
  different and decorated by its surroundings.
- **The Mandelbrot set as an index.** Open Julia Sets and step through its
  presets: with `c` inside the set (the inset's ring on the grey shape) the
  Julia set is one piece; push `c` outside and it breaks into a cloud.
  Compare it side by side with the Mandelbrot set (**Compare with…**) and
  zoom both near the same `c`: the two shapes look alike there.
- **Smooth versus banded colour.** In the Mandelbrot set switch
  *Colouring* to *Bands*: whole iteration counts give contour lines; the
  smooth count removes them.
- **Same rule, other questions.** The Buddhabrot uses exactly the
  Mandelbrot iteration but asks where orbits travel, not how fast they
  leave.

## Further reading

- Benoît Mandelbrot, *The Fractal Geometry of Nature* (1982).
- Heinz-Otto Peitgen and Peter Richter, *The Beauty of Fractals* (1986):
  escape-time images and the connection between the two sets.
- John Milnor, *Dynamics in One Complex Variable* (3rd ed., 2006): the
  mathematics, including the distance estimate.
- Inigo Quilez's articles on [distance estimation](https://iquilezles.org/articles/distancefractals/)
  and [smooth iteration counts](https://iquilezles.org/articles/msetsmooth/).
