# Gradient Descent

Start with flat glass, look at the light it makes, and work backwards
through every ray to find which way to bend the surface.

## The idea

The other two solve a tidy equation for where the light should go. This one
knows nothing about squares or transport. It has a simulator that turns
glass into a picture, a **loss** that says how wrong the picture is, and the
loss's **derivative** with respect to every height of the glass. Move the
heights a little against that derivative and repeat. It is how neural
networks are trained, with a lens in place of the network, and it works for
any lens whose light can be simulated.

## How it works

Forwards ([`solver.ts`](solver.ts), `gradient`): slopes from heights by
central differences; four rays through each square, bent by Snell's law;
each ray's light shared between the four pixels round where it lands; the
picture blurred; the loss is the mean squared difference from the picture
wanted, blurred the same way.

Backwards, the chain rule in the opposite order:

1. **Pixels**: twice the difference, blurred again.
2. **Landing points**: moving a ray shifts its light between its four
   pixels, so its force is the difference between them.
3. **Slopes**: the derivative of Snell's law, `(D − h)(k I + 2 k′ s sᵀ)`.
4. **Heights**: the transpose of the central differences.

A test checks the result against finite differences.

Two things make it work in practice. The raw gradient moves each point on
its own and makes gravel; solving a Poisson equation with it (a **Sobolev
gradient**) turns "send this ray left" into a smooth bulge. And light only
feels a pull from pixels under it, so the blur starts at 14 pixels wide and
narrows by stages to 0.7. No round may throw a ray further than a quarter of
the blur, and a round that makes things worse halves the pace.

## Parameters

As in [Mesh Morph](../mesh-morph/README.md), with *Boldness* for how far a
round may move the light.

## What to look for

- **The chart goes up in steps.** Each time the blur narrows, new errors
  appear and are worked off.
- **The sharpest picture of the three**: 3.6% error on the lettering, against
  9.2% and 13.3%, because it minimises the error of the real picture, with
  the exact bending, rather than an equation that stands for it.
- **Overlaps.** Nothing forbids two parts of the glass from lighting the same
  place, and in the early rounds they do: bright folded lines, like a pool's.

## Limits

- It finds a good glass, not the best one; where it ends up depends on the
  blur's schedule.
- Three to four times the rounds of the others.

## References

- Marios Papas et al., "Goal-based Caustics", Eurographics (2011).
- Merlin Nimier-David, Delio Vicini, Tizian Zeltner and Wenzel Jakob,
  "Mitsuba 2: A Retargetable Forward and Inverse Renderer", SIGGRAPH Asia
  (2019), whose caustic example this echoes.
- John Neuberger, *Sobolev Gradients and Differential Equations* (1997).
