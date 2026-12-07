# Rule-Based ABS

Anti-lock brakes as production systems have worked since the late 1970s: a
valve block between the master cylinder and each brake, worked by rules on
the wheel-speed sensors' signals, cycling each brake round the point where
its wheel would lock.

## The idea

ABS cannot see the road's grip. It sees each wheel's speed (a toothed ring
and a sensor at each wheel) and, here, the car's deceleration (an
accelerometer, as cars with stability control carry). From them:

- **The car's speed.** The fastest wheel's, as long as one wheel still
  rolls; when every wheel slips (on ice) the fastest is slower than the
  car, so the estimate may fall no faster than the accelerometer says the
  car is slowing.
- **Each wheel's slip** against that speed, and its deceleration against
  the car's: a wheel slowing much faster than the car is heading for a
  lock.

Each brake then goes through a cycle of phases, several times a second:

    build   pressure rises at full rate
    hold    the wheel slows 0.6 g faster than the car: hold
    dump    its slip passes the threshold: let pressure go until the wheel
            spins back up
    rehold  hold while it recovers
    slow    build again, slowly, towards the lock point it has just found

so the wheel's slip circles round the tyre's peak. Two rules keep the car
straight on a road that grips differently on each side: the rear brakes
share the lower of their two pressures (select-low), and the front brake on
the grippier side may exceed the other only by an allowance that grows over
about a second (yaw-moment build-up delay), giving the driver time to steer
against the turn.

## How it works

[`model.ts`](model.ts): the speed estimate, then each wheel's phase from its
slip and deceleration, then the select-low and the build-up delay. Below
9 km/h it lets the pedal through.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Road | As [no ABS](../locked/README.md) |
| Slip that releases a brake | The dump threshold (20%) |

Preset **Tuned for snow**: 30%, on snow.

## What to look for

- **Straight stop**: 39.6 m on dry and 48.7 m on wet, against locked
  wheels' 41.7 and 56.7 m; the dots in the grip panel cycle up and down the
  curve near its peak, and the wheel speeds in the chart saw-tooth under
  the car's.
- **Snow and ice**: 122.1 and 317.3 m, a little longer than locked wheels:
  those roads' curves peak at 31% and 39% slip and barely fall when locked,
  and a 20% threshold lets go before the peak. At 30% (preset): 116.6 m on
  snow, 305.8 m on ice.
- **Brake and swerve**: it steers round the obstacle (2.08 m clear on dry,
  1.89 m on wet), stopping in 46.2 m.
- **Split-μ stop**: it stays straight (5°, 0.9 m off the line, 8° of
  steering) and takes 107 m; the others spin.
- **Repeated stops**: stops grow from 61.8 to 68.1 m as the discs reach
  550 °C; full pedal gives it some reserve against the pads' fade.

## Limits

- Real valve blocks switch in steps (pulsed build), and the rules have more
  cases (rough roads, cornering, gear changes, a stuck wheel).
- The thresholds are fixed; production systems adapt them to the road they
  sense.

## References

- Robert Bosch GmbH, *Bosch Automotive Handbook*, on ABS control cycles.
- Sergio M. Savaresi and Mara Tanelli, *Active Braking Control Systems
  Design for Vehicles*, Springer (2010).
