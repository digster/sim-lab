# Grains

Sand as thousands of spheres that cannot overlap and resist sliding over
each other. Pour them from a spout into a heap, or release a column and
watch it slump. Rust, on the CPU, with position-based dynamics.

## The idea

The most direct way to simulate sand is to simulate the grains. Engineers
use the **discrete element method** (Cundall and Strack, 1979): every
contact is a stiff spring with a damper and a friction slider, integrated
with steps small enough for the stiffest spring. Games and films use a
cheaper, sturdier relative, **position-based dynamics** (Macklin et al.,
2014), which this follows: instead of forces, grains that overlap are moved
apart directly, and friction removes sliding directly.

Each small step ([`src/grains.rs`](src/grains.rs), `substep`):

1. **Predict.** Every grain moves under gravity with its velocity, ignoring
   the others, to a predicted position.
2. **Project contacts.** For every pair closer than their two radii, push
   both apart along the line between them until they just touch. Then
   friction, on the same contact: the part of their relative motion this
   step that slides along the contact is removed entirely if it is smaller
   than `μ` times the overlap (**static** friction: they stick), or reduced
   by 0.8 `μ` times the overlap otherwise (**kinetic**: they slide). The
   floor is a contact with a grain that cannot move. Pairs are visited one
   after another, each seeing the corrections already made.
3. **Update.** The velocity is how far the grain actually moved, divided
   by the step.

Neighbours are found by sorting grains into cells one diameter across.

Two things were needed for heaps to stand:

- **Stacking.** One pass over the contacts cannot carry the floor's push up
  through a heap in one step, so the heap stayed soft and friction had no
  grip: heaps settled at 13–20° (by the fitted flank) whatever the
  friction above 0.6. Macklin et al.'s remedy (after Guendelman
  et al.'s shock propagation) is to treat lower grains as heavier while
  contacts are projected, so in each contact the upper grain does most of
  the moving: a grain's weight is `exp(−20 · height in metres)`.
- **Disorder.** Grains landing exactly on top of earlier ones, or a column
  packed in a lattice, stand in perfect vertical stacks, which frictional
  grains that cannot roll hold up as pillars. The spout's grains are turned
  and shifted at random, and a column is first poured into a cylinder that
  holds it for a second while it settles into a random packing.

Grains do not rotate: with only positions, a grain cannot roll, so they
behave like rough, angular sand rather than marbles.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Pour a heap from a spout (held just above the heap's top), or collapse a column |
| Grains | How many (500 to 20,000; radius 1 cm, ±10%) |
| Friction | `μ` for static friction (kinetic is 0.8 `μ`), between grains and with the floor |
| Column height ÷ radius | The column's shape |
| Substeps per frame | More: stiffer contacts and steadier heaps, at a cost |

## What to look for

- **The heap's angle.** When a pour is done and has settled for three
  seconds, the console reports the heap's height and base. With 3,000
  grains (measured), as atan(height ÷ base radius):

  | Friction | Height | Base radius | Angle | Fitted flank |
  |----------|--------|-------------|-------|--------------|
  | 0.3 | 0.14 m | 0.32 m | 23° | 21° |
  | 0.6 | 0.19 m | 0.29 m | 33° | 21° |
  | 1.0 | 0.22 m | 0.27 m | 40° | 28° |

  The heap's top is rounded, so a line fitted along its flank (the console
  reports it too) is shallower than the overall angle. Dry sand's angle of
  repose is 30–35°.
- **Frictionless (a puddle)**: without friction there is no heap at all.
- **Column collapse.** The default column (height twice its radius) slumps
  into a mound 0.26 m high over a base radius of 0.40 m. *Tall column*
  (six times) runs out much further. Compare with *Sand column* in Snow
  (MPM).

## Limits

- Grains are 2 cm across: a real heap of sand has millions of grains, this
  has thousands. Shapes are spheres; real sand's angularity is stood in for
  by grains that cannot roll.
- Position-based contacts are not stiff springs: the heap is slightly
  springy, and a few grains on its surface never quite come to rest (three
  seconds after a pour, the fastest still moves at 0.2–0.3 m/s).
- The stacking weights are a numerical device: they make the heap stand,
  but they also change how forces pass through it.
- Single-threaded: about 8,000 grains at 12 substeps run at 25–35 frames a
  second here.

## References

- Miles Macklin, Matthias Müller, Nuttapong Chentanez and Tae-Yong Kim,
  "Unified Particle Physics for Real-Time Applications", SIGGRAPH (2014).
- Miles Macklin, Kier Storey, Michelle Lu et al., "Small Steps in Physics
  Simulation", Symposium on Computer Animation (2019).
- Eran Guendelman, Robert Bridson and Ronald Fedkiw, "Nonconvex Rigid
  Bodies with Stacking", SIGGRAPH (2003): shock propagation.
- Peter A. Cundall and Otto D. L. Strack, "A Discrete Numerical Model for
  Granular Assemblies", Géotechnique (1979).
