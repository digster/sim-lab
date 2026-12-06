# Slip Controller

Brake-by-wire holding each wheel at the slip where its tyre grips most, as
continuous slip control on a future braking system could: the bound on
what brake control can do in a straight line.

## The idea

A wheel's slip, κ = (v − ωR) / v, says where its tyre is on the
grip-against-slip curve. Hold κ at the curve's peak and the tyre gives the
most it can, for as long as the stop lasts. A rule-based ABS circles round
the peak because it cannot measure slip well (it does not know the car's
speed exactly, nor where the peak is); this controller is told both: the
car's true speed (as an optical ground-speed sensor gives) and the road's
peak slip (as though the road had been identified). With that, a feedback
law can hold the slip steady.

Holding every wheel at its own peak is not always what a driver wants. On
a road that grips differently on each side, the two sides brake very
differently, and the car turns.

## How it works

[`model.ts`](model.ts): for each wheel, the error against a target of 90%
of the peak's slip drives a proportional-integral law on the brake torque,
T = I − kp (κ − κ*) Tfull with dI/dt = −ki (κ − κ*) Tfull (kp = 4,
ki = 40/s), kept between zero and the pedal's demand. Below 7 km/h the
pedal goes straight through.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Road | As [no ABS](../locked/README.md) |
| Target slip | As a share of the peak's (90%) |

## What to look for

- **Straight stop**: the shortest on every road: 39.2 m on dry, 47.4 m on
  wet, 115.3 m on snow, 300.3 m on ice. The dots sit just short of the
  curve's peak. The tyres' best (35.5 m on dry) also needs no time to fill
  the brakes and no load moving forwards.
- **Brake and swerve**: it clears the obstacle (1.83 m on dry, 2.41 m on
  wet).
- **Split-μ stop**: it spins (99°): each side brakes at its own limit, and
  the difference turns the car faster than the driver can steer.

## Limits

- It knows what no production system does: the car's true speed and the
  road's peak.
- No yaw control: a production version would trade some stopping for
  stability, as ABS does.

## References

- Sergio M. Savaresi and Mara Tanelli, *Active Braking Control Systems
  Design for Vehicles*, Springer (2010), on slip control.
- Rajesh Rajamani, *Vehicle Dynamics and Control*, 2nd edition, Springer
  (2012), on tyre slip and longitudinal control.
