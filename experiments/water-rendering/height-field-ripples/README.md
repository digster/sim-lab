# Height-Field Ripples

The two-buffer wave equation behind many games' ripple effects, run on the
CPU in a JavaScript sketch. Rain falls, you can click and drag to disturb the
water, and ripples spread, interfere and reflect off the edges.

## The idea

Every other algorithm in this experiment evaluates a formula of time. This
one *simulates*: the surface is a grid of heights, and each step moves every
cell according to its neighbours. That is the discrete wave equation, and it
needs only two buffers, the heights now and the heights one step ago:

```
next[i] = (left + right + up + down) / 2 − previous[i]
next[i] *= damping
```

Each cell moves toward the average of its four neighbours and keeps its
momentum (the `− previous` term). With the neighbours halved like this the
wave speed sits exactly at the stable limit of the scheme. Damping takes a
little energy out each step so ripples fade.

## How it works

- [`waves.js`](waves.js): `HeightField` holds the two buffers. `step` applies
  the rule above, writing the new heights over the old ones in place (each
  cell's old value is read before it is overwritten) and then swapping the
  buffers. `drop` adds a smooth cosine-shaped bump.
- [`main.js`](main.js): the sketch (see `docs/web-runtime.md`). The grid has
  one cell per 3 device pixels. Each frame: rain drops land at random, the
  field steps (`Steps per frame` times), then every cell is shaded:
  - **refraction:** the slope (central differences) shifts where you see a
    tiled pool floor through the surface;
  - **caustics:** the curvature (a Laplacian) acts as a lens, brightening
    the floor under dips and darkening it under bumps. It is measured two
    cells out, because the grid carries a checkerboard mode (period 2) that
    a one-cell Laplacian would amplify into cross-hatching;
  - **light:** a diffuse term from the normal and a sharp highlight where
    the surface faces the light, tinted with the water colour.

  The small image is scaled up to the canvas with smoothing.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Damping | How quickly ripples fade (closer to 1 keeps them longer) |
| Steps per frame | Simulation speed: more steps per frame, faster ripples |
| Drop size | Radius of rain drops and of disturbances you make |
| Rain | Random drops, about eight a second |
| Water colour | Tint of the water |

Click to drop, drag to stir.

## What to look for

- Two ripples cross without disturbing each other (interference), and
  bounce off the edges of the pane.
- Bright and dark rings on the floor travel with each ripple: those are the
  caustics.
- Raise damping towards 0.999 and the pool fills with overlapping ripples;
  lower it and they die within a few rings.

## Limits

- The four-neighbour stencil makes ripples slightly squarish, and waves of
  all lengths travel at the same speed (no dispersion), so this is a pool or
  a puddle, not an ocean.
- One CPU step per cell per frame in JavaScript: fine at this resolution,
  slow at full device resolution.
- Edges reflect everything; real shores absorb.

## References

- Hugo Elias, "2D Water" (the classic description of this two-buffer effect).
- Any introduction to finite-difference methods for the wave equation, e.g.
  the stability condition for the explicit five-point scheme.
