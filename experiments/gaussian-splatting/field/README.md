# Radiance Field

No surface, no points. A function of place and direction, that has learned what to say.

## The idea

Think of the scene as coloured fog. At every place it has a density, and sends a colour that may differ by direction. To find a pixel's colour, walk along its ray in small steps:

```
colour = Σ  (what light is left) × (what this step stops) × (this step's colour)
```

Where the fog is thin nothing happens; where it is thick the walk ends. A wall is fog that is very thick all of a sudden.

Now the trick. Every part of that sum can be **differentiated**. If the pixel comes out too red, one can work out for every number in the fog whether more or less of it would have helped, and how much. Change all of them a little. Take other pixels. After a
million rays the fog looks like the scene.

NeRF (2020) kept the fog in one large neural network, and learned for a day. Here, as in most that came after, most of it lies in a **grid**: at each place a density and seven numbers that mean nothing in particular. A small **network** (24 hidden numbers) makes a colour
of those seven and the direction.

## How it works

- [`field.ts`](field.ts), `ray`: the walk forwards. `back`: the same walk backwards, from the error in the colour to every number's share in it. All derivatives are written out by hand, and the tests compare them with small steps.
- **Coarse to fine.** The grid begins with 28 places across, then 48, then 72. A coarse one settles quickly *where* things are.
- **Empty space is skipped.** Two thirds of the box hold nothing. Every hundred steps they are marked, and rays pass over them.
- **Density costs a little.** Otherwise haze stays wherever no photograph objects.
- [`main.ts`](main.ts) draws with the graphics card: the same grid as a 3D texture, the same network in the shader.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Photographs, Steps, Rays a step | |
| Grid | |
| What density costs | |
| Show | The picture; density alone; or all colours as seen from one fixed side |

## What to look for

| Steps | 250 | 500 | 1,000 | 2,000 | 3,000 |
|---|---:|---:|---:|---:|---:|
| Kept-back photographs | 24.2 dB | 26.0 | 27.8 | 28.7 | 29.0 |
| Seconds of work | 4 | 10 | 21 | 41 | 64 |

- **Out of fog, a scene.** The first seconds are the best. The plinth comes first, then the ball, the box, the leaves.
- **Colours from one side.** Turn the scene with this on: the gleams stay put on the ball. Switch back, and they move.
- **Density alone** is what it takes the shape to be. The ball is no shell but fog all through, for the same reason as
  with splats: a mirror image lies behind the mirror.
- **Nine photographs**: 23.7 dB after 1,000 steps and 23.5 after 2,000.

## Limits

- Slow: every ray stops at some eighty places. Splats draw only what is there.
- A leaf thinner than a cell of the grid is a smear.
- Two million numbers for a scene that takes a hundred lines to describe.

## References

- Ben Mildenhall, Pratul Srinivasan, Matthew Tancik, Jonathan Barron, Ravi Ramamoorthi and Ren Ng, "NeRF", ECCV (2020).
- Cheng Sun, Min Sun and Hwann-Tzong Chen, "Direct Voxel Grid Optimization", CVPR (2022): nearest to what is done here.
- Thomas Müller, Alex Evans, Christoph Schied and Alexander Keller, "Instant Neural Graphics Primitives with a Multiresolution Hash Encoding", SIGGRAPH (2022).
- James Kajiya and Brian Von Herzen, "Ray Tracing Volume Densities", SIGGRAPH (1984): the sum.
