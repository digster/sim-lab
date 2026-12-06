# Single-Track

The bicycle model with real tyres: still one wheel per axle, but each with
the shared Magic Formula tyre, wheels that spin, and weight that moves
from axle to axle. Everything the linear model cannot do happens at the
limit, and this model reaches it.

## The idea

Three things change from the [linear bicycle](../linear-bicycle/README.md):

- **Tyres that saturate.** Each axle's force follows the Magic Formula of
  its combined slip (cornering and driving or braking share one friction
  circle), with the slip lagged so the car can stop and stand.
- **Wheels that spin.** The engine drives the rear wheel, the brakes slow
  both (72% at the front), and the road's force on each tyre turns it
  back: I ω' = T − Fx R. Too much throttle spins the rear wheel up; too
  much brake locks a wheel.
- **Weight transfer.** Accelerating at ax moves m ax h / L of load from the
  front axle to the rear (braking, the other way). The more load, the more
  grip, so braking into a corner gives the front grip and takes it from
  the rear.

## How it works

[`model.ts`](model.ts): each step, the axle loads from the acceleration
(lagged 0.1 s, as the body pitches onto its springs), each axle's
velocity in its wheel's frame, the tyre forces from the shared
`TyreSlip` (two tyres per axle, half the load each), the wheels' spins,
then the body. The rear tyres grip 10% more than the front (wider tyres),
and the front tyres are softer, so the car understeers.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Manoeuvre, Road, Test speed, Step steer angle, Sine with dwell amplitude | See the [experiment](../README.md) |
| Front / rear tyre stiffness factor | The slope of each axle's tyre curve (not its peak) |

## What to look for

- **Limit understeer** on the skidpad: it holds the circle to 74 km/h
  (0.95 g), then the front tyres saturate and the car runs wide however
  much more the driver steers (watch the front friction circles fill and
  the yaw-rate line fall away from the steering's).
- **Lift-off oversteer** (preset): on the circle at 0.8 g, the throttle
  shut and the steering held, the yaw rate rises 16% as weight moves to
  the front and the rear lets go a little.
- **A spin** in the sine with dwell at 10° (preset): the rear saturates
  during the reversal, the sideslip reaches 74° and the car does not come
  back. At 6° it recovers.
- **Small steering** agrees with the linear model (a 0.5° step at 72 km/h
  within 4%): below the limit the two are the same car.
- **Drive it on snow** (preset *Circuit on snow* then W A S D): throttle in
  a corner spins up the rear wheel, its friction circle fills with drive,
  and the rear slides out: power oversteer. Hold it with opposite lock.

## Limits

- Both tyres of an axle share one slip and one load: no lateral load
  transfer, which the [two-track model](../two-track/README.md) adds.
- No body roll or pitch beyond the lagged load transfer, no suspension
  geometry, no aerodynamics beyond drag.

## References

- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), chapter 1, the nonlinear single-track
  model.
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapter 5.
