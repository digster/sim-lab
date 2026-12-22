# Eddy Currents

A metal sheet slides under magnets. The currents that swirl in it are a
brake at low speed and a cushion at high speed.

## The idea

Metal passing under a magnet sees the field come and go, and currents flow
in loops in the sheet. They resist the change: a loop ahead of the magnet
turns so as to push it away, one behind so as to pull it back. Slide faster
and the currents grow, but they make a field of their own, and that changes
the picture. Beyond a certain speed the sheet has no time to let the field
in at all. Its currents become a **mirror image** of the magnet, floating
beneath it with the same pole facing up. A mirror image pushes up and hardly
drags.

## How it works

[`sheet.ts`](sheet.ts). Describe the current by a height map ψ whose contours
are the paths of the current. For a thin sheet the equations separate into
ripples: one with wavenumbers `(k_x, k_y)` answers

`ψ = −i k_x v S B₀ / (k² (1 + i k_x v μ₀ S / 2k))`,

with `v` the speed and `S` the sheet's conductivity times thickness. So:
take the magnets' field, split it into 128 × 128 ripples with a **fast
Fourier transform**, multiply each, and transform back. Drag and lift are sums
over the same ripples. Nothing is stepped in time; every speed is one
multiplication away, which is how the curves are drawn.

The speed that divides the two worlds is `w = 2 / (μ₀ S)`: 11 m/s for 4 mm of
aluminium. For a strip of field, drag is greatest there and lift equals it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Magnets | One pole, a north and a south, or a train's row |
| Speed | Up to 100 m/s |
| Let it slow down by itself | The magnets on a 400 kg cart, braked by their own drag |
| Sheet, Thickness | More conductance lowers `w` |
| Magnets above it | The field, and everything with it, fades quickly with height |
| Colour | The whole field, or without the currents' own |

## What to look for

- **Slow**: loops sit half ahead and half behind the pole's edges, and the
  colour under the magnets hardly changes.
- **Fast**: loops sit under the poles, and the colour drains away: the sheet
  has pushed the field out.
- **Braking to a stop**: at first the drag *grows* as the cart slows. Then it
  fades to nothing, which is why such brakes need something else to hold a
  car still.
- **Lift over drag** is about `v / w`, better and better with speed. A train
  on this principle needs wheels to start.

## Limits

- The sheet is thin and endless; in a thick one currents crowd to the
  surface.
- The magnets repeat every 40 cm (the transform's habit), so keep them near
  the middle.

## References

- James Clerk Maxwell, "On the Induction of Electric Currents in an Infinite
  Plane Sheet of Uniform Conductivity", Proceedings of the Royal Society 20
  (1872): receding images.
- John Reitz, "Forces on Moving Magnets due to Eddy Currents", Journal of
  Applied Physics 41 (1970).
- Richard Post and Dmitri Ryutov, "The Inductrack: A Simpler Approach to
  Magnetic Levitation", IEEE Transactions on Applied Superconductivity 10
  (2000).
