# Raycast with Tyre Model

The raycast vehicle with its wheels given back their spin, a tyre model
for their grip, and an engine and gearbox to drive them: what simulation
racing games build on the same rays.

## The idea

The body and its four rays are the [raycast vehicle](../raycast/README.md)'s,
and so is the hull that keeps the body itself out of the ground when it
rolls over. What changes is the contact:

- each wheel **spins**, with its own inertia (and its share of the drive
  train's): the drive turns it, the brakes slow it, and the tyre's force
  turns it back;
- each tyre's **force** comes from how it slips: the contact point's
  velocity in the wheel's frame against the rim's speed gives a slip ratio
  and a slip angle, and the Magic Formula of the Tyre Models experiment
  (combined slip, load sensitivity, and the relaxation lag that lets a car
  stand still) gives the force;
- the **engine and gearbox** of the drivetrain experiments (a 150 kW
  engine through a torque converter and six automatic gears) drive the
  rear, the front or all four wheels through open differentials (40 : 60
  between the axles).

So the car can do what the clamped impulses cannot: spin its wheels off
the line, lock them under the brakes, and slide its tail under power or
the handbrake, with the tyre letting go progressively rather than all at
once.

## How it works

[`model.ts`](model.ts): for each wheel, each step, the ray gives its load,
the tyre (`TyreSlip` in [`../shared/tyre.ts`](../shared/tyre.ts)) its force
from the slips, applied to the body at the contact; the wheel's spin then
moves under its drive share, the tyre's torque and the brakes. The gearbox
([`../shared/autobox.ts`](../shared/autobox.ts)) turns at the driven wheels'
average speed. The hull ([`../shared/hull.ts`](../shared/hull.ts)) acts
after the forces, as in the raycast vehicle.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Start | Where the car starts |
| Wheel contact | One ray, or a fan of rays |
| Driven wheels | Rear, front, or all four |

## What to look for

- **Full throttle from rest** (W): the driven wheels spin up past the car
  for a moment (the wheel speeds are in the panel).
- **Full brakes** (S): the wheels lock and the tyres slide.
- **The handbrake** (Space) in a corner: the rear wheels lock and the tail
  comes round.
- On the scripted lap: 29.4 s, within 0.6 m of the line, the same with any
  driven wheels (the driver never asks for more grip than the tyres have);
  15 ms a simulated second (the hull adds about a tenth).

## Limits

- The tyre's load comes from its ray's spring; the wheel has no vertical
  mass of its own, so it cannot hop.
- One surface (dry tarmac).
- The hull's limits are the raycast vehicle's: sixteen points, and a
  height field with no faces on its sheer steps.

## References

- Hans B. Pacejka, *Tyre and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), on the Magic Formula.
- Brian Beckman, "The Physics of Racing" (1991–2001).
