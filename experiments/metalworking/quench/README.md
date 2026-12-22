# Quenching

A red-hot bar goes into water. It comes out cold, hard, and at war with
itself.

## The idea

The skin cools first and shrinks round a core that is still hot and big. It
is pulled, and being hot itself it gives. Then the core cools, and shrinks
inside a skin that has already set too large: now the skin is squeezed and
the core pulled, and nothing is hot enough to give any more.

Steel does something else besides. Hot, its atoms are packed as
**austenite**; cold, they want another packing and need time to change. Give
them time and they make soft **pearlite**. Cool too fast and they snap over
below about 330 °C into **martensite**: three times as hard, and 1% longer
each way. So each ring shrinks, then *swells*. Who swells last decides:

- If only the skin hardens (a thick bar, or plain carbon steel, which needs to
  be cooled very fast), it swells against a core that does not, and ends
  **squeezed**. Cracks cannot open in it. Axles and gears are made so.
- If the bar hardens right through (a thin bar), the core swells last and
  stretches a skin that is already glass-hard: it ends **pulled**. That is how
  tools crack in the bucket.

## How it works

[`round.ts`](round.ts): 40 rings, everything a function of the distance from
the middle.

1. **Heat** out through the rings, one tridiagonal solve a step. The bath's
   grip depends on the surface's temperature: water boils hardest against it
   at about 280 °C.
2. **Structure.** Pearlite forms at a rate that peaks at 560 °C and gives off
   heat. Martensite depends only on how cold it is (Koistinen and
   Marburger's rule).
3. **Stress** (`fit`): find how far each ring moves so that everything balances,
   by Newton's method. Each ring's stress is cut back to what its mixture can
   bear at its heat. Metal in the middle of changing over gives way to even a
   small push (transformation plasticity), and that is included.

The clock is not steady: each step is as long as lets no ring change by more
than a few degrees.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Steel | Stainless never changes structure; alloy steel is patient, and hardens deep |
| Cooled in | Water, oil, an air blast, still air |
| Diameter | How far the heat has to come |
| Taken out at | Below about 750 °C there is no austenite left to harden |
| Then tempered at | An hour in an oven: some hardness given up for peace |

## What to look for

At the end, along the bar (MPa, + is pull):

| Bar | Skin | Core | Hardness, skin and core (HV) |
|---|---:|---:|---:|
| Stainless, 40 mm, water | −243 | +460 | 170, 170 |
| Plain carbon, 50 mm, water | −1027 | +621 | 500, 255 |
| Plain carbon, 10 mm, water | +131 | −331 | 553, 557 |
| Alloy, 10 mm, water | **+320** | −424 | 618, 618 |
| Alloy, 10 mm, oil | +22 | −22 | 599, 599 |
| Alloy, 80 mm, water | −625 | −5 | 614, 491 |

- **The stress turns over** on the way down: watch the orange line cross zero
  as the skin starts to swell, and again as the core does.
- **Oil instead of water** for a thin alloy bar gives almost the same hardness
  and a fifteenth of the pull. That is why tool steels are quenched in it.
- **Tempering** at 550 °C takes away most of the stress and a good deal of the
  hardness.

## Limits

- A long bar, far from its ends, cooled evenly all round.
- One curve stands for the whole of a steel's temper; a real one is a chart
  measured for each steel, with other structures (bainite) in between.
- Nothing cracks here; a skin pulled hard only means that it might.

## References

- D. P. Koistinen and R. E. Marburger, "A general equation prescribing the
  extent of the austenite-martensite transformation", Acta Metallurgica 7
  (1959).
- G. W. Greenwood and R. H. Johnson, "The deformation of metals under small
  stresses during phase transformations", Proceedings of the Royal Society A
  283 (1965).
- George Totten, Maurice Howes and Tatsuo Inoue (eds.), *Handbook of Residual
  Stress and Deformation of Steel* (2002).
