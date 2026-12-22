# Drivers and Cruise Control

Sugiyama's circle: people, cars on cruise control, and one patient driver.

## The idea

The **intelligent driver model** says how hard a driver speeds up or brakes,
from three things they can see: their own speed, the gap ahead, and how fast
it is closing. They would like an open road and a certain speed; they would
also like a gap of a couple of metres plus about a second's drive, more if
they are closing in. The two wishes are weighed against each other:

`dv/dt = a [1 − (v/v₀)⁴ − (s*/s)²]`

Nothing in it is unreasonable, and nobody here ever hits anyone. But a line
of such drivers can be **unstable**: with a small `a` they take so long to
make good a difference in speed that the gap has changed by the time they
have, and every ripple is passed back larger.

## How it works

[`idm.ts`](idm.ts) steps every car 20 times a second.

- **People** have a small `a` (0.75 m/s²) and a judgement that is off by a
  little that drifts from second to second.
- **Cruise control** is the same formula with `a` = 2.6 and no drift. Its time
  gap is *longer* (1.1 s against 0.9).
- **The patient car** (after Stern and others' experiment) does not chase the
  car ahead. It drives at its own average speed of the last half minute,
  lets a gap open, and lets waves run out in it.

`calm` in [`../shared/road.ts`](../shared/road.ts) is the theory: from the
slopes of the formula it says whether a ripple grows. The chart draws the
crowdings where it does in red.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cars, Length of the road | How full it is |
| Cars on cruise control | Spread evenly among the people |
| One patient car | Outlined in white |
| People's carelessness | Gives ripples something to start from; not what makes them grow |
| People speed up at | The remedy: above about 2 m/s² they stay even |
| Time gap, Speed they would like | |

Press on a car to hold its brake; B has someone brake for two seconds.

## What to look for

On 230 m, after ten minutes; speeds in km/h, energy per car and kilometre
compared with even flow:

| Cars | Even flow would be | People alone | Half on cruise control | All | One patient car |
|---:|---:|---:|---:|---:|---:|
| 14 | 30.8 | 30.4 | 29.0 | 27.6 | 30.2 |
| 16 | 27.4 | 26.6 | 25.3 | 23.6 | 26.4 |
| 18 | 23.7 | **13.2** | 21.2 | 19.7 | 20.8 |
| 20 | 19.9 | 10.7 | 13.5 | 16.1 | 11.1 |
| 22 | 16.3 | 8.6 | 10.9 | **12.8** | 9.1 |

- **The edge.** Theory puts it between 14 and 16 cars. At 16 there are
  ripples; at 18, a standing jam.
- **Cruise control has a price and a prize.** On an empty road its longer gaps
  make everyone a little slower. On a full one it is half as fast again.
- **One car in eighteen is enough** to turn 13 km/h into 21, and halve the
  energy. With 22 it cannot raise the average, but still cuts the energy by a
  third, because the others stop braking so hard.

## Limits

- One lane, no overtaking, everyone alike but for their slips.
- People's reaction time is not modelled as a delay but as gentleness; the two
  act much the same.
- Sugiyama's jam ran back at 20 km/h; this one does 13.

## References

- Martin Treiber, Ansgar Hennecke and Dirk Helbing, "Congested traffic states
  in empirical observations and microscopic simulations", Physical Review E 62
  (2000).
- R. Eddie Wilson and Jonathan Ward, "Car-following models: fifty years of
  linear stability analysis", Transportation Planning and Technology 34
  (2011).
- Raphael Stern et al., "Dissipation of stop-and-go waves via control of
  autonomous vehicles", Transportation Research Part C 89 (2018).
