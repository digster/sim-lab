# Torque Vectoring

A differential whose split a controller chooses: torque away from a wheel
that spins, and more to the outside wheel when the car turns less than the
steering asks, so the drive itself helps steer.

## The idea

An open or limited-slip differential can only send torque to the slower
wheel. An active differential, with a clutch on each side (as in Audi's
sport differential, or GKN's twin-clutch units), can send it to either,
the faster outside wheel included. More drive on the outside wheel pushes
that side forwards and turns the car into the corner; more on the inside,
out of it.

The controller here does two things:

- **Traction**: it moves torque away from a wheel slipping more than 10%,
  towards its partner (at most 60% of what it can move).
- **Yaw**: it compares the car's yaw rate with what the steering asks for
  (v tan δ / L, a neutral car's) and moves gain × (asked − actual) of
  torque to the outside wheel, so an understeering car is helped round and
  an oversteering one calmed; never onto a wheel that already spins.

The split is TL = T/2 − ΔT and TR = T/2 + ΔT, with ΔT at most half the
axle's torque plus 300 N m.

## How it works

[`model.ts`](model.ts): the two terms above, smoothed over 50 ms, then each
wheel driven by its share against its road torque.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Scripted throttle, Road | As the [open differential](../open/README.md) |
| Yaw gain | How hard it steers with the split (0 leaves only the traction term) |

## What to look for

- **Hairpin exit** (preset, half throttle): it runs 0.60 m wide on the way
  out, against 1.0 to 1.25 m for the others, and leaves the hairpin as fast
  or faster (59.2 km/h 40 m on). The torque bars favour the outside wheel.
- **Split-μ launch** (35% throttle): 26 km/h after 5 s, as quick as the
  locked differential and yawing less (1.0° against 1.4°): it gives the dry
  wheel the torque, but no more than the yaw allows.
- **Tight turn**: a 4.76 m circle, nearly the open differential's.
- **Set the gain to zero**: what is left is traction control by torque
  transfer.

## Limits

- An ideal device: any split up to its limit, instantly but for the
  smoothing; real units are limited by their clutches' capacity and speed.
- The target is neutral steer; production controllers shape it with speed
  and driver inputs.

## References

- Leonardo De Novellis, Aldo Sorniotti and Patrick Gruber, "Wheel Torque
  Distribution Criteria for Electric Vehicles With Torque-Vectoring
  Differentials", IEEE Transactions on Vehicular Technology 63 (2014).
- Rajesh Rajamani, *Vehicle Dynamics and Control*, 2nd edition, Springer
  (2012), chapter 8, on yaw control.
