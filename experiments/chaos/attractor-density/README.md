# Strange-Attractor Density (C)

A two-dimensional map iterated hundreds of millions of times, counting how
often the orbit visits each pixel. The counts, shaded on a log scale, show
the attractor's folds and filaments, which a scatter of a few thousand
points cannot. Clifford and de Jong maps; the library's first C program.

## The idea

Some maps of the plane, (x, y) → (f(x, y), g(x, y)), stretch and fold it
like dough: nearby points are pulled apart (chaos) but everything stays in
a bounded region. An orbit then never settles and never repeats, yet stays
on a fractal set, a **strange attractor**. Two families of four-parameter
maps, made popular by Clifford Pickover and Peter de Jong:

    Clifford:  x' = sin(a y) + c cos(a x),   y' = sin(b x) + d cos(b y)
    de Jong:   x' = sin(a y) − cos(b x),     y' = sin(c x) − cos(d y)

A single orbit visits the whole attractor, some parts far more often than
others. Counting visits per pixel estimates the attractor's **invariant
density**; its range is enormous (a fold's crease is visited millions of
times more than a faint sheet), so it is drawn on a log scale.

## How it works

[`main.c`](main.c):

- `iterate`: one step of the chosen map.
- The main loop, every frame: ~25 ms of iterations, each adding one to its
  pixel's counter; then the counts are shaded, log(1 + n) / log(1 + the
  largest), raised to *Contrast*, through a palette, and the frame is sent
  through the C helper (`simlab_frames_write`, `../../../sdk/c/simlab.h`).
- On a change of map or coefficients: the counts start over, the orbit
  runs 1000 steps to fall onto the attractor, and 200,000 more to measure
  its extent, which is then framed.
- The Sim Lab contract by hand: the starting parameters from
  `SIMLAB_PARAMS`, later ones from JSON lines on stdin (read without
  blocking; `json_value` picks out the few fields needed), pause and quit.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Map | Clifford or de Jong |
| a, b, c, d | The coefficients: most values give a strange attractor; some collapse to a few points or a loop |
| Palette | Ember, Ice, or Ink on paper |
| Contrast | Exponent on the log density: lower brings out faint sheets |

## What to look for

- **Refinement.** The first frames show the attractor's outline; in a few
  seconds the folds and creases sharpen as the counts grow.
- **Speed.** Measured: about 43 million iterations a second (217 million
  in the first 5 seconds), four sines and cosines each, on one core.
- **The presets.** Each set of coefficients is a different attractor; nudge
  one slightly and the shape usually changes only slightly, but sometimes
  the attractor collapses into a handful of points (a periodic orbit).

## Limits

- Single-threaded: the loop is easy to split across cores (one orbit each,
  counts added together) or to move to a GPU.
- 32-bit counters: after about four billion visits to one pixel they would
  wrap (hours at this rate).

## References

- Clifford A. Pickover, *Chaos in Wonderland: Visual Adventures in a
  Fractal World* (1994).
- Paul Bourke, "Clifford attractors" and "Peter de Jong attractors"
  (paulbourke.net, 1990s): coefficient sets and pictures.
- Julien C. Sprott, *Strange Attractors: Creating Patterns in Chaos*
  (1993): searching for attractors by their Lyapunov exponent.
