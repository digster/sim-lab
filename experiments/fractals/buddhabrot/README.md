# Buddhabrot

The Mandelbrot iteration, asked a different question: not *how fast* an
orbit escapes, but *where it goes* on the way. A Python program that
samples millions of orbits and shows the density of their paths, refining
the picture about once a second.

## The idea

For a random `c`, iterate `z → z² + c` from 0. If the orbit escapes within
the limit, add one to every pixel its points `z₂, z₃, …, zₙ` landed on.
Repeat for millions of `c`. Points that never escape are skipped (they sit
on the set's attracting cycles and would pile up there). The density of
visits is the **Buddhabrot** (Melinda Green, 1993), named for the seated
figure it shows with the real axis upright.

The limit changes the picture. Orbits that escape quickly spread into a
soft halo; orbits that take thousands of steps before leaving trace fine
filaments. The **Nebulabrot** shows three limits at once in three colours:
red for the full limit, green for a tenth of it, blue for a fortieth.

Counting only the orbits that do **not** escape gives the
**Anti-Buddhabrot**: those orbits converge onto the set's periodic cycles,
which light up as bright discs and points.

## How it works

Everything is in [`main.py`](main.py), with NumPy.

1. **Sampling**: a batch of 250 000 random `c` over the drawn region
   (real −2.1…1.1, imaginary −1.6…1.6). `in_main_bulbs` drops those in the
   main cardioid and period-2 bulb, which never escape.
2. **Escape steps** (`escape_steps`): iterate the whole batch, recording
   when each orbit passes `|z| > 2`, and drop finished orbits from the
   working arrays, so the cost follows the orbits still running.
3. **Accumulation** (`accumulate`): orbits within a channel's limit (and
   not escaping almost at once, which only adds haze) are re-iterated,
   sorted longest first so the ones still running are always a prefix of
   the arrays; each step adds the points to a histogram with `np.add.at`.
4. **Rendering** (`render`): the plane is symmetric about the real axis, so
   each histogram is added to its mirror image. Each channel runs from a
   black point (the faint haze in the disk `|z| < 2`) to a high percentile,
   and is lifted with a power of 0.6.
5. The image is written with `lab.image()` (see `docs/native-programs.md`,
   output `image`): a still the app replaces whenever the file changes.
   Once the sample budget is spent the program idles; changing a parameter
   starts over.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Colouring | Nebulabrot (three limits) or Buddhabrot (one, in warm grey) |
| Iteration limit | The longest orbit counted (red channel in the Nebulabrot) |
| Orbits counted | Escaping (Buddhabrot) or trapped (Anti-Buddhabrot) |
| Samples (millions) | When to stop refining |
| Exposure | Brightness, without recounting |
| Orientation | Sitting (real axis vertical) or lying |

## What to look for

- **Noise turns into structure.** The first images are grainy; the
  filaments sharpen as samples accumulate. That is Monte Carlo: noise falls
  as one over the square root of the samples.
- **Limits.** The *Low-limit ghost* preset (50 iterations) is a soft cloud;
  2000 shows filaments, mostly in red, from orbits that skim the set's
  boundary for a long time.
- **The Anti-Buddhabrot** marks where trapped orbits end up: a bright disc
  for the main cardioid's fixed points, smaller ones for each bulb's cycle.

## Limits

- CPU and Python: 40 million samples take under a minute (46 s in a test
  container; NumPy runs this on one core). The pictures online use
  billions, often on the GPU.
- Random sampling wastes most samples on orbits that escape at once.
  Importance sampling (Metropolis-Hastings, Alexander Boswell's method)
  concentrates samples near the boundary.

## References

- Melinda Green, "The Buddhabrot Technique" (1993).
- Alexander Boswell, "Rendering the Buddhabrot with Metropolis-Hastings"
  (2007).
