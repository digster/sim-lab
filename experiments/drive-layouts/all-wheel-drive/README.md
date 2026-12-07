# All-Wheel Drive

All four wheels driven all the time, through a centre differential that
splits the torque between the axles in a set proportion, and an open
differential on each axle. Rally cars, many performance cars and some
saloons are built this way.

## The idea

Driving all four tyres means each has less to do: the launch is limited by
the grip of the whole car, μ g, rather than one axle's. But the front and
rear axles must still be free to turn at different speeds (in a corner the
front wheels travel further than the rear), so a third differential sits
between them.

A planetary centre differential splits the torque in a fixed ratio, set by
its gear sizes: s to the front, 1 − s to the rear, whatever the axles'
speeds. Like an open differential it is only as strong as the axle that
grips least: once one axle reaches its limit, the other gets no more than
its share. The best split matches the axles' loads, and those move: under
hard acceleration the rear carries more, so a rear-biased split (40 : 60,
or 30 : 70) uses more of the grip off the line, and makes the car rotate
rather than push under power in a corner. Real systems add a viscous
coupling or clutches to the centre differential, or brake a spinning wheel.

## How it works

[`model.ts`](model.ts): of the gearbox's torque T (after the 3.15 final
drive), s T goes to the front axle and (1 − s) T to the rear, each through
an open differential (`openAxle` in
[`../shared/layout.ts`](../shared/layout.ts)). The gearbox turns at
s ωf + (1 − s) ωr, the axles' average speeds weighted by the split (power
in equals power out). Traction control, when on, trims the throttle by the
worst of the four wheels.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Road, Traction control, Weight on the front | As [front-wheel drive](../front-wheel-drive/README.md) |
| Front share of the torque | The centre differential's split (40% by default) |

Presets **More to the rear** (30 : 70) and **Even split** (50 : 50).

## What to look for

- **Launch on snow** (preset): 0.29 g from 10 to 30 km/h, the closed form
  for a 40 : 60 split (the rear axle runs out first), and 5.14 s to
  50 km/h, half front drive's 10.67 s. At 30 : 70 it falls to 0.24 g, at
  50 : 50 it is 0.27 g; the ideal for this car on snow is about 43 : 57
  (0.31 g).
- **Launch** (dry): 6.98 s to 100 km/h, little ahead of rear drive's
  7.23 s: past walking pace the engine limits it (0.69 g), not the tyres
  (1.06 g with the ideal split).
- **Hill start on snow**: 50 m in 8.7 s, where front drive cannot climb.
- **Power in a corner**: it pushes widest of the four (95% → 58% of the
  steering's yaw rate) because it speeds up fastest and drives the front
  tyres too.
- **Circuit on snow**: 75.08 s, about 2 s quicker than either two-wheel
  drive.

## Limits

- A fixed split with an open centre: one axle on ice holds the other to
  its little torque.
- No wind-up: an open centre differential has none (a locked one would
  scrub the tyres in a tight turn).

## References

- J. Y. Wong, *Theory of Ground Vehicles*, 4th edition, Wiley (2008),
  chapter 3, on the tractive effort of all-wheel drive.
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on centre
  differentials.
