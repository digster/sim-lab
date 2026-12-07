# Kinematic Bicycle

The simplest car: no tyres and no forces, only geometry. Each wheel rolls
exactly where it points.

## The idea

Merge each axle's two wheels into one at its middle (a "bicycle"). If
neither wheel slips sideways, each moves along its own heading, so the
lines through the wheels' axles meet at the centre of the turn. With the
front wheel steered by δ and the wheelbase L, the rear axle follows a
circle of radius L / tan δ, at any speed. The centre of gravity, a
distance b ahead of the rear axle, travels at an angle β to the car's
heading:

    β = atan(b tan δ / L)
    yaw rate ψ' = v cos β tan δ / L
    x' = v cos(ψ + β),   y' = v sin(ψ + β)

## How it works

[`model.ts`](model.ts) integrates those equations; the speed along the
path changes with the drive, the brakes and resistance (none of which a
tyre limits here). The lateral acceleration reported is v times the yaw
rate.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Manoeuvre | What the scripted driver does (see the [experiment](../README.md)) |
| Road | Only the scripted speeds change: this model has no grip to lose |
| Test speed, Step steer angle, Sine with dwell amplitude | The open-loop tests |

## What to look for

- **The skidpad**: it holds the 40 m circle until the run's time is up,
  at 115 km/h and 2.58 g. Nothing in it can slide.
- **The yaw-rate chart**: the actual yaw rate is exactly the one the
  steering asks for; this model *is* that reference.
- **The lane change**: it follows the path most closely (0.25 m at
  80 km/h): its yaw answers the steering at once, with no lag.
- **At walking pace** the other three models drive the same circle as
  this one (the tests check it within 3%): at low speed geometry is all
  there is.

## Limits

- No limit to grip and no lag: wrong at any speed where tyres slip
  noticeably, which is most of driving.
- Sideslip comes only from geometry (5.2° at 10° of steer).

## References

- Rajesh Rajamani, *Vehicle Dynamics and Control*, 2nd edition, Springer
  (2012), section 2.2.
- Philip Polack, Florent Altché, Brigitte d'Andréa-Novel and Arnaud de La
  Fortelle, "The Kinematic Bicycle Model: A Consistent Model for Planning
  Feasible Trajectories for Autonomous Vehicles?", IEEE Intelligent
  Vehicles Symposium (2017).
