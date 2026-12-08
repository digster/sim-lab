# Arcade

The car as a point with a heading and a speed, glued to the ground: the
simplest model a driving game can ship, and still the right one for many.

## The idea

Throttle and brakes change the speed; the steering turns the heading at
the rate the front wheels of a bicycle would, v tan δ / L, but never faster
than the grip allows: a car can turn only until v ω reaches μ g, and past
that this one simply turns less (understeer, built in). The car's height
and tilt are the ground's under its four wheels.

So it stores four numbers. It cannot slide, spin or leave the ground, and
it never does anything the player did not ask for: the feel is designed,
not emergent. Racing games before the mid-1990s were built this way, and
many kart and casual racers still are, with drifts and jumps added as
scripted moves rather than physics.

## How it works

[`model.ts`](model.ts): speed from the drive force (torque, then power
limited), the brakes, drag and rolling resistance; heading from the
bicycle's rate, clipped by grip; height as the mean of the ground under the
four wheels, pitch and roll from the front against the rear and the left
against the right.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Start | Where the car starts: the lap's start, before the ramp, before the kerb, before the banked end |

Keys: W A S D or the arrows, Space for the handbrake, R to reset.

## What to look for

- **The ramp**: it climbs and drops down the far side in a frame, pitching
  24° as its front wheels fall 1.1 m; it never leaves the ground.
- **Full lock at speed**: it turns no harder than 1 g (the test checks it);
  the panel gives the rate it turns and, when the grip is the limit, the
  far higher rate its front wheels ask for.
- It laps the circuit in 29.2 s, within 0.5 m of the line, and costs 3 ms
  to simulate a second.

## Limits

- No weight transfer, no sliding, no jumps: anything a game wants from them
  has to be added on purpose.

## References

- Marco Monster, "Car Physics for Games" (2003), on the step from this to
  a physical car.
