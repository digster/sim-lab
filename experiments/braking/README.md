# Braking and ABS

A tyre grips best while it still turns, slipping a little against the road;
lock it and it slides, grips less, and cannot steer. Four ways of working
the brakes from full pedal at 100 km/h: none, a fixed pressure, rule-based
ABS and an ideal slip controller.

## The problem

Brakes can give far more torque than the tyres can take: this car's front
brakes give 2160 N m each against the 1500 N m or so a front tyre can push
at 1 g. So full pedal locks the wheels. How much that costs depends on the
road's grip-against-slip curve: the force rises with slip to a peak (at 18%
slip on a dry road in this tyre model, 9% on wet, 31% on snow, 39% on ice)
and falls beyond it, to 92% of the peak when locked on dry, 78% on wet, 95%
on snow and 96% on ice. What locking always costs is steering: a sliding
tyre's force points against its sliding, so turning the wheels does
nothing.

Brake control holds each wheel near its peak instead. It has to find the
peak without being told the road, from the wheel-speed sensors, a few
times a second, through hydraulics that take a tenth of a second to fill.

## The algorithms

All four share the car ([`shared/fourwheel.ts`](shared/fourwheel.ts):
Vehicle Handling's two-track model with a road surface under each wheel),
the brakes ([`shared/brakes.ts`](shared/brakes.ts): a 72 : 28 front-to-rear
balance, hydraulics that fill in 0.12 s and empty in 0.06 s, discs that
heat and pads that fade), the scenes ([`shared/scenes.ts`](shared/scenes.ts))
and the view ([`shared/world.ts`](shared/world.ts), with a panel of each
tyre on its grip curve in [`shared/sketch.ts`](shared/sketch.ts)). Each
algorithm's `model.ts` chooses each brake's pressure, never more than the
pedal asks.

| Algorithm | Each brake gets | Stop on dry | On wet | Split-μ | Brake and swerve |
|-----------|-----------------|-------------|--------|---------|------------------|
| [No ABS](locked/README.md) | What the pedal asks | 41.7 m | 56.7 m | spins (90°) | hits at 43 km/h |
| [Threshold Braking](threshold/README.md) | A fixed 68% | 43.6 m | 57.2 m | spins (92°) | clears by 0.91 m |
| [Rule-Based ABS](abs/README.md) | Cycles round the peak | 39.6 m | 48.7 m | straight (5°) | clears by 2.08 m |
| [Slip Controller](slip-control/README.md) | Held at the peak | 39.2 m | 47.4 m | spins (99°) | clears by 1.83 m |

(From 100 km/h, full pedal; the tyres' best, every tyre at its peak with
no time to build the pressure, is 35.5 m on dry and 43.0 m on wet. The
tests check the orders.)

## The scenes

- **Straight stop**: full pedal from 100 km/h, on the chosen road.
- **Split-μ stop**: the same with the left wheels on ice and the right on
  dry tarmac; the driver steers to keep to the lane.
- **Brake and swerve**: an obstacle in the lane 36 m ahead (the tyres'
  best stop on a dry road is 35.5 m): full pedal and, at once, a lane
  change 3.5 m to the left.
- **Repeated stops**: ten stops from 130 to 30 km/h, each followed by full
  throttle back up (as much heat as a hard mountain descent), then one from
  100 km/h to rest; shown at four times speed.

The panel at the top right puts each wheel (its colour as in the chart) on
the front tyre's grip-against-slip curve: rolling on the left, locked on
the right. The wheels panel shows each brake's torque and each wheel's
slip; the chart, all four wheels' speeds against the car's.

## What to look for

**Straight stops**, metres from 100 km/h:

| Road | No ABS | Threshold (68%) | ABS | Slip controller | Tyres' best |
|------|--------|-----------------|-----|-----------------|-------------|
| Dry | 41.7 | 43.6 | 39.6 | 39.2 | 35.5 |
| Wet | 56.7 | 57.2 (locks) | 48.7 | 47.4 | 43.0 |
| Snow | 120.3 | 120.2 (locks) | 122.1 | 115.3 | 110.1 |
| Ice | 309.6 | 309.6 (locks) | 317.3 | 300.3 | 275.4 |

On wet the curve falls most past its peak, and ABS gains most (14%). On
snow and ice it hardly falls, so locking costs little, and a rule-based ABS
that releases at 20% slip, short of those roads' late peaks, stops a little
longer than locked wheels; set its threshold to 30% (preset) and it stops
in 116.6 m on snow and 305.8 m on ice. On real loose snow and gravel ABS is
known to lengthen stops too (a locked tyre ploughs a wedge of snow).

**Steering.** In the swerve, locked wheels go straight and hit the
obstacle at 43 km/h (62 km/h on wet); ABS and the slip controller steer
round it. Threshold braking set for dry clears it on dry, but its pressure
locks the wheels on wet and it hits.

**Split-μ.** Braking each side to its own limit gives a turning moment the
driver cannot hold: locked wheels, threshold braking and the slip
controller all spin. ABS keeps the car straight (5°, 0.9 m off the line)
with two rules: the rear brakes share the lower pressure (select-low), and
the front brake on the dry side builds only slowly above the other
(yaw-moment build-up delay). It pays for it: 107 m.

**Fade.** Ten stops from 130 km/h heat ABS's front discs to 550 °C, where
the pads have 57% of their grip; its stops grow from 61.8 to 68.1 m, and
the last, 100 to 0, takes 45.5 m against 39.6 m cold. Threshold braking
suffers most (66.7 to 94.9 m): its fixed pressure has no reserve to make up
the pads' lost grip, where full pedal under ABS does, in part. Locked
wheels put the energy into the tyres, not the discs (69 °C).

The property tests ([`tests/braking.test.mjs`](tests/braking.test.mjs))
check that no stop beats the tyres' best, no brake gets more than the pedal
and pads allow, the brakes' heat never exceeds the energy lost, and the
results above.

## Further reading

- Robert Bosch GmbH, *Bosch Automotive Handbook*, on ABS control cycles.
- Sergio M. Savaresi and Mara Tanelli, *Active Braking Control Systems
  Design for Vehicles*, Springer (2010), on slip control and its limits.
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 3, on braking performance.
