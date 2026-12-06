# Transmissions

One car and one engine, launched flat out to 140 km/h five times, each
time with a different way of getting the engine's power to the wheels: a
manual with a clutch, a torque-converter automatic, a dual-clutch gearbox,
a CVT, and, for comparison, an electric motor on one fixed gear.

## The problem

An engine makes its torque in a band of speeds (here 270 N m from 2000 to
4500 rpm, 150 kW at 6390 rpm) and none at all at rest, while a car needs
the most force at walking pace and the least at motorway speed. The
**tractive-force diagram** (bottom right) shows the mismatch: the force a
car gets at its driven wheels against road speed. Its ideal is the
constant-power hyperbola, F = P / v. Each gear gives one arch under it;
a gearbox steps from arch to arch; a CVT slides along the hyperbola; an
electric motor's own curve is the hyperbola. And at rest the engine must
be joined to wheels that are not turning: by a slipping clutch, or by oil.

## The algorithms

The drivetrain is a **chain of devices**: engine, clutch (or converter),
gearbox, final drive, wheels. Each turns at its own speed and hands torque
to the next; rigidly joined devices move as one body (their inertias added
through the ratio squared), and where they are joined by friction, a
clutch passes whatever torque keeps them together if it can, and slips at
its capacity if not. BeamNG.drive models its powertrain the same way, as a
tree of such devices. The chain is drawn under the road with each device's
speed and torque, and how it is joined: locked (green), slipping (orange),
through oil (blue), open (grey).

Shared: the engine, motor, clutch solver and torque converter
([`shared/powertrain.ts`](shared/powertrain.ts)), the straight-line car
with its driven rear wheels on the shared tyre
([`shared/vehicle.ts`](shared/vehicle.ts)), the scripted launch
([`shared/run.ts`](shared/run.ts)) and the view
([`shared/view.ts`](shared/view.ts)). The scripted driver eases the
throttle when the wheels slip more than 10% (traction control), so every
launch is limited by grip, not wheelspin.

Measured (dry road, the scripted launch; the tests check the order):

| Algorithm | 0–60 km/h | 0–100 km/h | Drive broken by changes | Clutch heat in the launch |
|-----------|-----------|------------|-------------------------|---------------------------|
| [Manual](manual/README.md) | 3.47 s | 7.19 s | 0.37 s, two changes | 40 kJ |
| [Torque-Converter Automatic](automatic/README.md) | 3.53 s | 7.81 s | none | 23 kJ (the converter's slip is not counted) |
| [Dual-Clutch](dual-clutch/README.md) | 3.32 s | 6.93 s | none | 37 kJ |
| [CVT](cvt/README.md) | 3.44 s | 6.91 s | none, no changes | 35 kJ |
| [Electric, One Gear](electric/README.md) | 2.96 s | 5.80 s | none, no changes | none |

## What to look for

- **The force over time** (bottom middle): the manual's falls to nothing
  at every change; the automatic's and dual-clutch's barely dip; the CVT's
  and motor's are smooth curves.
- **The diagram's working point**: it follows the top of each gear's arch,
  jumps to the next one at the change, and is held down by the grip limit
  (red) in first. The automatic's arches rise steeply at low speed: the
  converter multiplying torque. The CVT's single curve follows the
  hyperbola.
- **The chain**: in the manual the clutch link turns orange while
  launching and grey while changing; the automatic's converter link is blue
  until it locks up (green) above 50 km/h; the dual-clutch has two clutch
  links, one driving and one waiting with the next gear.
- **Drive them**: W and S for throttle and brake; the manual also takes C
  (clutch), 1–6, N and K (starter). Pull away in the manual with the
  clutch up at idle and it stalls.

The property tests ([`tests/transmissions.test.mjs`](tests/transmissions.test.mjs))
check that through a locked clutch the wheels get the engine's torque
times the ratios and the efficiency, that no clutch passes more than its
capacity, that an engagement's heat is the ½ I1 I2 / (I1 + I2) Δω² of
kinetic energy it destroys, that dropping the clutch at 1000 rpm stalls
the engine and at 2800 rpm does not, that changing up at the limiter is
quickest, that the CVT holds its engine speed, and the order of the
launches.

## Further reading

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011).
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2, on acceleration performance and the tractive-force diagram.
- Lino Guzzella and Antonio Sciarretta, *Vehicle Propulsion Systems*, 3rd
  edition, Springer (2013).
