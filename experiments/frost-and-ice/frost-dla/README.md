# Frost (Aggregation)

Frost growing up a cold window by diffusion-limited aggregation: random
walkers that freeze where they touch frost.

## The idea

Water molecules in the air wander at random (Brownian motion). Witten and
Sander's **diffusion-limited aggregation** (1981) keeps only that:

1. A walker starts somewhere above the frost and takes random steps.
2. If it steps next to frost, it freezes there (with probability
   *stickiness*), becoming part of the frost.

Nothing else is needed for frost's fern-like branching. A tip sticking out
of the frost meets wandering walkers before they can reach the hollows
behind it, so tips grow faster and shade their neighbours ("screening"),
then split when a side bump starts catching walkers of its own. The result
is a fractal: in two dimensions DLA clusters have a fractal dimension of
about 1.7, between a line and a filled area.

## How it works

The model is [`dla.ts`](dla.ts), the drawing [`main.ts`](main.ts):

- The pane is a grid (one cell per 3 device pixels) wrapping round at its
  sides. The bottom row, the cold edge of the frame, is frost from the
  start.
- *Walkers* move at once, *Steps per frame* times a frame: up with
  probability ¼(1 − drift), down ¼(1 + drift), left or right ¼ each.
  *Drift* is a slight pull towards the cold edge.
- A walker that wanders too far above the frost starts again 40 to 80 rows
  above the frost in a random column. Far enough to diffuse before
  arriving; starting them right above the frost makes them land almost
  straight down and pack densely, and measuring from the single tallest
  tip instead lets that tip catch nearly every walker.
- Each freeze is numbered, so the drawing can shade frost by age: newest
  white, older bluer. When the frost reaches the top, the pane is covered
  and growth stops; pressing on the pane melts a hole (warm breath),
  walkers start inside it, and frost creeps back in from its edges.

[`../tests/dla.test.mjs`](../tests/dla.test.mjs) checks, on random sizes,
seeds and settings, that every frozen cell touches frost that froze before
it (the frost is one piece grown from the edge) and that drift pulls
walkers towards the cold edge. (That second check was added after a bug:
the probabilities were once inverted, and walkers drifted away.)

## Parameters

| Parameter | Effect |
|-----------|--------|
| Walkers | How many wander at once: more grow frost faster |
| Steps per frame | Moves per walker per frame |
| Stickiness | 1: freeze on first touch (feathery); low: walkers slip deeper before freezing (denser) |
| Drift towards the cold edge | 0: pure diffusion; higher: more direct arrival, denser frost |
| Seed | The random sequence |
| Show walkers | Draw the walkers (orange) |

## What to look for

- **Screening.** Tall fronds keep growing; short ones under them stop.
- **Stickiness.** *Feathery* (1.0) versus *Dense* (0.08): with low
  stickiness walkers can creep into the hollows before they freeze, and the
  frost fills in.
- **Breath.** Press on the frost: it melts, and new frost grows back in
  from the edges of the hole.

## Limits

- A square grid: real frost follows ice's hexagonal crystal, which this
  ignores (see the other algorithms).
- Walkers do not interact or condense in the air; no temperature.

## References

- Thomas A. Witten and Leonard M. Sander, "Diffusion-Limited Aggregation, a
  Kinetic Critical Phenomenon", Physical Review Letters (1981).
- Paul Meakin, *Fractals, Scaling and Growth Far from Equilibrium* (1998).
