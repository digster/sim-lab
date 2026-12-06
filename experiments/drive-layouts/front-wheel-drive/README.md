# Front-Wheel Drive

The engine drives the front wheels, which also steer; the rear wheels roll
free. The layout of most small and mid-sized cars: the engine, gearbox and
differential sit in one block over the driven wheels, there is no shaft to
the back, and the cabin gets the room.

## The idea

Two things set front drive apart, both about the front tyres:

- **Accelerating moves load off them.** As the car speeds up, its weight
  shifts back by m ax h / L, so the front axle carries less the harder it
  pulls. The most it can accelerate at is μ g b / (L + μ h): the load
  transfer works against it. Climbing does the same (the slope tips the
  weight back).
- **They steer and drive at once.** A tyre's grip is one friction circle:
  what it spends pushing the car forwards it cannot spend turning it. Add
  power in a corner and the front tyres run out first, so the nose runs
  wide (understeer), which most drivers find easy to catch: lift and it
  tucks back in.

What it has going for it: the engine's weight over the driven wheels, which
helps on snow, and stability, since the rear tyres only have to hold the
tail.

## How it works

[`model.ts`](model.ts): the gearbox's torque (after the 3.15 final drive)
goes to the front axle through an open differential (half to each wheel,
`openAxle` in [`../shared/layout.ts`](../shared/layout.ts)), and the gearbox
turns at the front wheels' average speed. Traction control, when on, trims
the throttle so that neither front wheel spins past the slip of the road's
peak grip.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Launch, hill start on snow, power or lift-off in a corner, circuit |
| Road | Dry, wet, snow, ice (the hill is always snow) |
| Traction control | Off: full throttle reaches the wheels |
| Weight on the front | Moves the centre of gravity along the wheelbase |

Preset **Front-heavy hatchback**: 62% on the front, as a front-drive car
usually has.

## What to look for

- **Launch** (dry): 0.43 g from 10 to 30 km/h, its closed-form limit, and
  8.26 s to 100 km/h, against rear drive's 0.65 g and 7.23 s. In the wheels
  panel the front circles shrink as the car pulls away, and the rear ones
  grow.
- **Hill start on snow**: it cannot climb 14%: the front wheels spin at
  the limit of their grip and the car creeps 8.6 m in 24 s (by the closed
  form it should just fail to move).
- **Power in a wet corner, no traction control** (preset): the car turns
  97% of what the steering asks, then 67% under power, 1.1 m outside the
  circle 1.5 s later.
- **Front-heavy hatchback**: 0.50 g off a dry line, and 0.16 g on snow,
  where it beats a rear-drive car with the same weight (0.12 g).

## Limits

- An open differential: in a tight corner the light inside front wheel
  spins first. Many sporty front-drive cars have a limited-slip
  differential, or brake the spinning wheel.
- No torque steer: unequal half-shafts pull the steering under power in
  real front-drive cars.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2.
- J. Y. Wong, *Theory of Ground Vehicles*, 4th edition, Wiley (2008),
  chapter 3.
