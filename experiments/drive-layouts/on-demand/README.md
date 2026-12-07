# All-Wheel Drive on Demand

Front-wheel drive most of the time, with a clutch in the shaft to the rear
axle that joins in when the front wheels slip. Most crossovers and many
hatchbacks with all-wheel drive work this way (with a Haldex coupling, or
one of its kind).

## The idea

The car is front-driven, with a propeller shaft to a rear differential, and
between them a clutch pack. In the first, reactive, couplings, a pump
between the front and rear shafts makes pressure from any difference in
their speeds, and the pressure squeezes the clutch. So while the front and
rear wheels turn alike the clutch is open and the car is front-driven,
saving the losses of driving the rear; once the front wheels slip, the
clutch passes torque to the rear, more the more they slip, up to a limit.

Because it works from the slip, it reacts only after the front has
slipped, and the pressure takes a moment to build: the car pulls away
front-driven, its front wheels flare, and the rear joins a fraction of a
second later. Once going, it sends the rear what the front cannot use,
which ends up close to the ideal split for the moment's loads. Later
couplings are electronically controlled and pre-load the clutch for a
launch.

## How it works

[`model.ts`](model.ts): the gearbox drives the front axle; the clutch's
capacity follows gain × |ωf − ωr| (600 N m per rad/s of the axles'
difference), lagged by the reaction time and capped at the most it can
pass. The shared clutch solver (`couple` in
[`../shared/powertrain.ts`](../shared/powertrain.ts)) decides whether it
slips (passing its capacity) or holds the axles together (passing what
keeps them alike). The front axle gets T − Tc, the rear Tc, each through an
open differential. Under braking the clutch opens, as real ones do so the
ABS can treat the wheels apart.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Road, Traction control, Weight on the front | As [front-wheel drive](../front-wheel-drive/README.md) |
| Coupling reaction | How long the pressure takes to build (s) |
| Most to the rear | The clutch's largest torque (N m, at the rear axle) |

Preset **Slow coupling**: 0.8 s.

## What to look for

- **Launch on snow** (preset): in the wheel-speed chart the front wheels
  flare first and the rear follow; the clutch passes 500 N m about 0.2 s
  after the throttle (0.4 s with the slow coupling). From 10 to 30 km/h it
  pulls 0.31 g, the ideal split's limit, and reaches 50 km/h in 4.76 s,
  quicker than the fixed 40 : 60 split's 5.14 s.
- **Launch** (dry): 0.63 g, between front and rear drive: the front wheels
  must slip before the rear helps, and on a dry road they slip little.
- **Hill start on snow**: 50 m in 8.2 s, where front drive alone cannot
  climb.
- **Power in a corner**: like the fixed split, it pushes wide (95% → 59%).

## Limits

- The first, reactive kind: modern couplings are pre-loaded by a computer
  from the throttle, the steering and the wheel speeds.
- One reaction time for building and releasing; real pumps and valves
  differ.

## References

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on all-wheel
  drive and couplings.
- J. Y. Wong, *Theory of Ground Vehicles*, 4th edition, Wiley (2008),
  chapter 3.
