# Julia Sets

The same iteration as the Mandelbrot set, `z → z² + c`, asked the other way
round: `c` is fixed, and every pixel is a different *starting point* `z₀`.
Drag to pan, scroll to zoom.

## The idea

For a fixed `c`, the **filled Julia set** `K(c)` is the set of starts whose
orbit stays bounded; its boundary is the Julia set `J(c)`. Every `c` gives a
different shape: rabbits, dragons, dendrites, dust.

One fact ties them to the Mandelbrot set (Fatou, Julia, 1919): `K(c)` is
**connected** exactly when the orbit of 0 stays bounded, that is, when `c`
is in the Mandelbrot set. If `c` is outside it, `K(c)` falls apart into
infinitely many separate points (a Cantor set, "Fatou dust"). The inset in
the corner draws the Mandelbrot set with a ring at the current `c`, so you
can see which case you are in.

## How it works

Everything is in [`julia.frag`](julia.frag).

1. `parameter()` gives `c`: the two sliders, or with *Move c around the
   set* a point travelling just outside the main cardioid, whose boundary
   is `c(θ) = e^{iθ}/2 − e^{2iθ}/4`. Near that boundary the Julia sets
   change fastest.
2. `julia(z, c)` iterates from the pixel's plane point (`planePoint`, Sim
   Lab's 2D view). Escaping points get a smooth escape count, as in the
   Mandelbrot shader, mapped from dark through the glow colour to white at
   the set's edge. Points that never escape are coloured by an **orbit
   trap**: the closest the orbit came to 0, which reveals structure inside
   the filled set.
3. `inset()` draws a small Mandelbrot set (80 iterations) in the corner
   and the ring at `c`.
4. `main()` averages four samples per pixel, since the boundary has detail
   below any pixel size.

## Parameters

| Parameter | Effect |
|-----------|--------|
| c, real part / imaginary part | The constant `c` |
| Move c around the set | Animate `c` along the edge of the main cardioid |
| Animation speed | How fast it moves |
| Iterations | The escape limit; raise it for sets with thin necks |
| Show c on the Mandelbrot set | The inset |
| Glow colour | Colour of the escaping region near the set |

Presets: *Dragon* (−0.8 + 0.156i), *Douady rabbit* (−0.123 + 0.745i, a
period-3 bulb), *Dendrite* (`c = i`, a tree with no interior), *San Marco*
(−0.75, the neck between the two biggest parts of the Mandelbrot set),
*Siegel disk* (−0.391 − 0.587i, where orbits rotate around a fixed point),
*Dust* (0.38 + 0.3i, outside the Mandelbrot set), *Animated*.

## What to look for

- **Connected or dust.** Move `c` from the Dragon preset across the edge of
  the inset's grey shape: the filled set thins at its necks, then breaks.
  The Dragon itself is just outside (0 escapes after about 250 steps), so
  it is really dust, but only at resolutions far beyond the screen's.
- **Period and arms.** `c` inside a bulb attached to the cardioid gives a
  Julia set whose pieces meet in groups: three at each junction for the
  rabbit (period-3 bulb), and so on.
- **The Mandelbrot set looks like its Julia sets.** Put this beside the
  Mandelbrot Set (**Compare with…**), zoom both near the same `c`: the
  local shapes match (Tan Lei's theorem, for Misiurewicz points).

## Limits

- 32-bit floats limit zooming, as for the Mandelbrot set.
- Escape time only shows the set's neighbourhood; dust and thin
  dendrites are found only where a sample lands on them.

## References

- Gaston Julia, "Mémoire sur l'itération des fonctions rationnelles" (1918),
  and Pierre Fatou's work of the same years.
- Heinz-Otto Peitgen and Peter Richter, *The Beauty of Fractals* (1986).
- Tan Lei, "Similarity between the Mandelbrot set and Julia sets",
  *Communications in Mathematical Physics* (1990).
