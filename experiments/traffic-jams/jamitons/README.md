# Jamitons

Traffic with no cars in it: a crowding and a speed at every place, moving like
a gas. Its waves keep their shape for ever, and look like detonations.

## The idea

From a helicopter, traffic is a fluid. Cars are neither made nor lost, so
crowding `ρ` changes only by what flows in and out. Drivers settle towards the
speed that suits the crowding, `U(ρ)`, over a few seconds `τ`, and are held back
by a kind of pressure `h(ρ)` when the road ahead fills:

`ρ_t + (ρu)_x = 0`
`(u + h)_t + u (u + h)_x = (U − u) / τ`

There is a race in this. News of a change ahead travels back through the
traffic at a speed set by the pressure. Drivers who had all the time in the
world would pass it on at a speed set by `U`. If the second is the faster,
`h′(ρ) < −U′(ρ)`, drivers are always acting on old news, and even flow falls
apart into steep-fronted waves that run on unchanged. In gases the same race
decides when a flame turns into a detonation; the waves in traffic were named
**jamitons**.

## How it works

[`gas.ts`](gas.ts): 360 stretches of road. What crosses each boundary is found
by the **HLL** formula from the fastest news in either direction; inside
each stretch crowding slopes a little (*minmod*), so that fronts stay sharp
without wiggles; two half-guesses are averaged (Heun). What leaves one
stretch enters the next, so the number of cars does not change at all.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Crowding | Of a road nose to tail |
| How hard crowding ahead pushes back | The pressure: turn it up and drivers react sooner |
| Seconds drivers take to settle | Longer makes longer waves |
| Length, Time runs | |

Press on the road to slow the traffic there.

## What to look for

- **One straight line.** The lower chart plots crowding against flow for every
  place on the road. In even flow all are one point of the curve. In a steady
  wave they lie on a straight line, and the line's slope is the wave's speed.
- **Which way.** At 55% the line slopes down and the waves run backwards; at
  18% it slopes up and they run forwards, though more slowly than the cars.
- **Steep in front, long behind**: cars brake sharply as they meet the wave's
  tail end, and pull away slowly.
- **Fewer cars get through** than if they kept even: at 50% and a pressure of
  3, 1,500 an hour instead of 1,710.
- **Watchful drivers**: at a pressure of 14 the same road stays even.

## Limits

- Within a wave some places carry more cars than any even flow could, a known
  trait of these models.
- Nobody overtakes, and all drivers are one average driver.

## References

- A. Aw and Michel Rascle, "Resurrection of 'second order' models of traffic
  flow", SIAM Journal on Applied Mathematics 60 (2000).
- Morris Flynn, Aslan Kasimov, Jean-Christophe Nave, Rodolfo Rosales and
  Benjamin Seibold, "Self-sustained nonlinear waves in traffic flow",
  Physical Review E 79 (2009).
