# Minimum Lap Time

The line optimised against the lap time itself, as the speed-profile solver
gives it, with the engine's limited power, the drag and the downforce in
the reckoning.

## The idea

Minimum curvature takes each corner as fast as possible, but a lap is not a
set of corners: the speed at a slow corner's exit is carried all down the
next straight, while the car is limited by its engine, not its grip. So it
pays to turn in later, apex later and straighten the exit, giving up a
little speed in the corner for more on the straight. Downforce changes the
sums again (fast corners grip harder). Rather than reason it out, this
algorithm asks the solver.

It starts from the minimum-curvature line and searches over changes to it
given at knots every 6 stations (about 18 m) and blended smoothly between
them: each knot in turn tried a step either way across the track, kept if
the lap is quicker; when a whole round finds nothing the step halves, from
1 m down to 1 cm. (A gradient's step is defeated by the track's edges, and
a lap time is a bumpy function of 300 separate offsets.)

## How it works

[`model.ts`](model.ts): the pattern search, a few milliseconds a frame;
its start from [`../shared/curvature.ts`](../shared/curvature.ts); each
trial lap from [`../shared/profile.ts`](../shared/profile.ts).

## Parameters

As the [centre line](../centreline/README.md); with **Downforce** the lines
differ more in the fast corners.

## What to look for

- 34.00 s round the Hairpin and esses, 0.47 s quicker than minimum
  curvature; 39.24 s round the Chicanes, 0.96 s quicker; on the Oval, all
  fast corners, only 0.03 s.
- The speed trace: higher on the straights after the slow corners, a
  little lower in them.
- It runs a little shorter than minimum curvature (858 m against 864 on the
  Hairpin and esses).

## Limits

- A local search: it finds a better line near minimum curvature, not
  necessarily the best line there is.
- The car is a point with a grip ellipse: no weight transfer, no tyre
  temperature, no driver.

## References

- F. Braghin, F. Cheli, S. Melzi and E. Sabbioni, "Race driver model",
  Computers & Structures 86 (2008).
- Daniel P. Kelly and Robin S. Sharp, "Time-optimal control of the race
  car: a numerical method to emulate the ideal driver", Vehicle System
  Dynamics 48 (2010).
