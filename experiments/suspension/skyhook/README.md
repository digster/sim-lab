# Skyhook

A semi-active damper that behaves as though the body hung from a damper
fixed to the sky (Karnopp, 1974), run beside the passive corner on the same
road.

## The idea

The damper the body would like pushes against the body's own speed over
the ground, F = csky żs: it would hold the body still whatever the wheel
did. No real damper can: it sits between body and wheel and resists only
their relative speed, F = c (żs − żu).

A semi-active damper has a valve that sets c quickly between a least and a
most. Skyhook control sets it so that the real force matches the sky's
whenever it can:

- when żs (żs − żu) > 0 the wanted force has the sign a damper can give:
  c = csky żs / (żs − żu), kept within its range;
- otherwise the damper would push the body the wrong way: it goes as soft
  as it can.

It needs no energy (it only sets a valve), only the body's speed (an
accelerometer, integrated) and the relative speed (a travel sensor).

What it does not do is damp the wheel: with the body still, skyhook asks
for nothing as the wheel hops, so the tyre's load swings more.

## How it works

[`model.ts`](model.ts): the law above, with the damper's range from 0.1 to
1.5 of the body's critical damping and csky set as a ratio of it; the
passive car beside it has ζ = 0.3. Both run in
[`../shared/sketch.ts`](../shared/sketch.ts) over the same road.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Road, Speed, Body frequency | As the [quarter car](../quarter-car/README.md) |
| Skyhook damping | csky as a ratio of the body's critical damping |

## What to look for

- **Rough road at 80 km/h** (preset): the body 1.00 m/s² RMS against the
  passive car's 1.42 (30% less); the tyre's load ±33.5% against ±23.9%.
- **Frequency sweep** (preset): the skyhook car's dots sit well below the
  passive curve around the body's resonance and match it near the wheel's.
- **Bump at 50 km/h**: the body peaks at 0.9 g against 1.5 g, but the
  wheel travels further (18.2 against 13.4 mm RMS).

## Limits

- An ideal valve, changing instantly; real ones take a few milliseconds.
- The sensors are perfect; real systems estimate the body's speed.

## References

- Dean Karnopp, Michael J. Crosby and R. A. Harwood, "Vibration Control
  Using Semi-Active Force Generators", *Journal of Engineering for
  Industry* 96 (1974).
- Sergio M. Savaresi, Charles Poussot-Vassal, Cristiano Spelta, Olivier
  Sename and Luc Dugard, *Semi-Active Suspension Control Design for
  Vehicles*, Butterworth-Heinemann (2010).
