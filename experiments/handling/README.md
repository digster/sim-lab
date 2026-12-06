# Vehicle Handling

How a car answers its steering, four ways: geometry alone, the linear
bicycle model that explains understeer and stability, a single-track model
with real tyres, and four wheels with their own loads. The same car runs
the same scripted manoeuvres in each, or you drive it (W A S D or the
arrows, Space for the handbrake, R to reset; or hold the pointer on the
road for analog steering and pedals).

## The problem

A car turns because its tyres slip (see [Tyre Models](../tyres/README.md)):
the front tyres point into the turn, the car's travel lags behind, and the
slip angles make the forces that turn it. How much each axle slips, and
which one runs out of grip first, decides the car's character:

- **Understeer**: the front slips more than the rear; the car turns less
  than its wheels point and needs more steering the faster it corners. At
  the limit it runs wide. Road cars are built this way: it is stable.
- **Oversteer**: the rear slips more; the car turns more than its wheels
  point. Past a critical speed it is unstable: it spins unless the
  driver catches it.

The models differ in how much of this they can show.

## The algorithms

All four share the reference car ([`shared/car.ts`](shared/car.ts): a
1400 kg rear-wheel-drive saloon, 2.6 m wheelbase, 52% of its weight on the
front, softer front tyres and grippier rear ones), the tyre
([`shared/tyre.ts`](shared/tyre.ts), Tyre Models' own), the courses
([`shared/course.ts`](shared/course.ts)), the driver
([`shared/driver.ts`](shared/driver.ts)), the run and its measurements
([`shared/run.ts`](shared/run.ts)) and the view
([`shared/view.ts`](shared/view.ts)). Each algorithm's `model.ts` is what
lies between the body and the road.

| Algorithm | Wheels | Tyres | Captures |
|-----------|--------|-------|----------|
| [Kinematic Bicycle](kinematic-bicycle/README.md) | 1 per axle | None: wheels roll where they point | Low-speed geometry |
| [Linear Bicycle](linear-bicycle/README.md) | 1 per axle | Linear, no limit | Understeer gradient, yaw response, critical speed |
| [Single-Track](single-track/README.md) | 1 per axle, spinning | The Magic Formula, combined slip | The limit: limit understeer, lift-off oversteer, spins, drifts |
| [Two-Track](two-track/README.md) | 4, spinning | The Magic Formula on each | Lateral load transfer, anti-roll balance, Ackermann, an open differential |

Measured on a dry road with the defaults (the tests check these):

| Manoeuvre | Kinematic | Linear | Single-track | Two-track |
|-----------|-----------|--------|--------------|-----------|
| Skidpad (40 m circle): fastest held | 115 km/h, 2.58 g | 103 km/h, 2.09 g | 74 km/h, 0.95 g | 70 km/h, 0.84 g |
| Step steer, 2° at 80 km/h: yaw rate, overshoot | 17.1°/s, 0% | 11.2°/s, 4% | 10.8°/s, 6% | 10.6°/s, 8% |
| Lane change at 80 km/h: furthest from the path | 0.25 m | 0.80 m | 0.95 m | 0.98 m |
| Sine with dwell, 10° at 80 km/h | Recovers | Recovers | Spins (sideslip 74°) | Spins (sideslip 63°) |
| Lifting off at 0.8 g on the 40 m circle | No change | No change | Yaw rate +16% | Yaw rate +22% |
| Circuit lap (same driver, same speed plan) | 39.4 s | 39.6 s | 39.7 s | 39.7 s |

## What to look for

- **The yaw-rate chart** (top right) compares the car's yaw rate with
  what the steering asks for if the tyres did not slip (v tan δ / L).
  Below the dashed line the car understeers; above it, it oversteers.
- **The skidpad**: the driver holds the 40 m circle while the speed
  creeps up. The kinematic and linear models never let go (2.58 g and
  2.09 g, which no road tyre can give); the single-track and two-track
  run wide at 0.95 g and 0.84 g, the front tyres first, leaving marks.
- **The sine with dwell**: the steering test that stability control
  (ESC) was made to pass. The linear models always recover; the real
  tyres' limit makes both nonlinear models spin at 10° (they recover at
  6°). The panel reports the rule's measure: the yaw rate one second
  after the steering ends, as a share of its peak (under 35% passes).
- **Lift-off oversteer**: on the circle at 0.8 g, lift off the throttle
  and hold the steering: weight moves to the front, the rear loses grip,
  and the car tightens its line (yaw rate up 16–22%). The linear models
  feel nothing.
- **The friction circles** (bottom left): how close each tyre is to its
  limit, and how driving or braking shrinks what is left for cornering.
- **Drive it**: on snow (μ 0.3), full throttle in a turn spins up the
  single-track's and two-track's rear wheels and the tail slides out
  (sideslip past 40° within two seconds); catch it with opposite lock.

The property tests ([`tests/handling.test.mjs`](tests/handling.test.mjs))
check that all four drive the same circle at walking pace, the linear
model's yaw rate and critical speed against their formulas, that the
nonlinear models agree with it for small steering and never corner harder
than their tyres allow, and the sine-with-dwell and lift-off results.

## The scripted driver

[`shared/driver.ts`](shared/driver.ts) steers by **pure pursuit**: it aims
at a point on the path 2 m + 0.3 s ahead and turns the wheels as a
bicycle would need to reach it, with a little integral action on the
distance from the path (as a driver adds lock when running wide). It
holds speed with a PI controller, brakes no harder than 0.7 μg and eases
the throttle when the driven wheels near peak slip, as a careful driver
would. The circuit's speed plan comes from its curvature with a friction
ellipse, so braking ends before each corner. The open-loop tests (step
steer, sine with dwell, lift-off) set the steering by the clock, so every
model gets exactly the same input.

## Further reading

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 6.
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapters 5 and 6.
- Rajesh Rajamani, *Vehicle Dynamics and Control*, 2nd edition, Springer
  (2012), chapters 2 and 3.
- NHTSA, FMVSS No. 126, "Electronic Stability Control Systems" (2007): the
  sine-with-dwell test.
- ISO 3888-1, "Passenger cars: Test track for a severe lane-change
  manoeuvre, Part 1: Double lane-change" (2018).
