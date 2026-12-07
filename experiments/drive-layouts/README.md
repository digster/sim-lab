# Drive Layouts

Which wheels a car drives changes how it pulls away, climbs, corners under
power and laps. This experiment drives one car (the same body, engine,
gearbox, tyres and weight) four ways: the front wheels, the rear wheels,
all four through a centre differential, and all four on demand. A slider
moves the weight front or back, as each layout usually brings its own.

## The problem

A tyre can push only as hard as its load times the road's grip, and a
car's load moves: back when it accelerates (and more when it climbs),
forwards when it slows, outwards in a corner. So the same engine gets a
different amount of drive onto the road depending on which tyres it turns.

For a car of mass m, wheelbase L, its centre of gravity a behind the front
axle, b ahead of the rear and h high, accelerating at ax, the axles carry

    Ff = m (g b − ax h) / L,    Fr = m (g a + ax h) / L

and with grip μ the most each layout can accelerate at is:

    front drive:  ax = μ g b / (L + μ h)     (accelerating unloads it)
    rear drive:   ax = μ g a / (L − μ h)     (accelerating loads it)
    all four:     ax = μ g                  (if the split matches the loads)

Front-driven tyres also steer, so a corner and the drive share one friction
circle; rear-driven tyres also hold the tail.

## The algorithms

All four share the car ([`shared/fourwheel.ts`](shared/fourwheel.ts):
Vehicle Handling's two-track model with a road surface under each wheel, a
slope and a weight distribution), the engine and automatic gearbox
([`shared/autobox.ts`](shared/autobox.ts): Transmissions' 150 kW engine and
torque converter, six gears), open differentials on each driven axle and
traction control ([`shared/layout.ts`](shared/layout.ts)), the scenes
([`shared/scenes.ts`](shared/scenes.ts)) and the view
([`shared/world.ts`](shared/world.ts)). Each algorithm's `model.ts` says
which axles are driven and how the torque is shared between them.

| Algorithm | Drives | Launch, dry: 0–100 km/h | Launch, snow: 0–50 km/h | Hill start, snow | Lap, snow |
|-----------|--------|-------------------------|-------------------------|------------------|-----------|
| [Front-Wheel Drive](front-wheel-drive/README.md) | The front axle | 8.26 s | 10.67 s | 8.6 m in 24 s, stuck | 77.00 s |
| [Rear-Wheel Drive](rear-wheel-drive/README.md) | The rear axle | 7.23 s | 9.26 s | 50 m in 23.4 s | 76.98 s |
| [All-Wheel Drive](all-wheel-drive/README.md) | Both, 40 : 60 | 6.98 s | 5.14 s | 50 m in 8.7 s | 75.08 s |
| [All-Wheel Drive on Demand](on-demand/README.md) | The front, the rear once the front slips | 7.31 s | 4.76 s | 50 m in 8.2 s | 75.25 s |

(Traction control on, 52% of the weight on the front; the tests check the
orders and the launches against the closed forms.)

## The scenes

- **Launch**: full throttle from rest after a second on the brakes. The
  panel reports 0–50 and 0–100 km/h and the mean acceleration from 10 to
  30 km/h, which the tyres limit (on dry, the engine limits the
  all-wheel-drive cars from about 0.7 g).
- **Hill start on snow**: the same up a 14% slope of packed snow. The slope
  tips the weight back as well, so front drive has the least grip where it
  needs it most.
- **Power in a corner**: a steady 20 m circle at 60% of the grip, then the
  steering held and full throttle. Measured: the yaw rate as a share of
  what the steering asks for (a neutral car's, v tan δ / L), before and
  1.5 s after; below 100% the car runs wide, above it turns tighter.
- **Lift-off in a corner**: the same circle at 90% of the grip, then the
  throttle shut.
- **Circuit**: a lap of Vehicle Handling's small circuit at a speed planned
  for the road's grip, the throttle squeezed out of each corner as the grip
  allows.

Traction control holds the worst driven wheel at the slip of the road's
peak grip (it is told the surface). The wheels panel on the left shows
each tyre's friction circle, its size the tyre's load (the faint ring a
quarter of the car's weight), with the force as a share of what that tyre
can give; the chart on the right shows the driven wheels' speed against
the car's.

## What to look for

**Launching.** The 10–30 km/h acceleration against the closed form above
(with the tyres' load sensitivity):

| Road | Front drive | Rear drive | All-wheel, 40 : 60 | On demand | Grip × g, ideal split |
|------|-------------|------------|--------------------|-----------|-----------------------|
| Dry | 0.43 g (limit 0.43) | 0.65 g (0.67) | 0.69 g (engine) | 0.63 g | 1.06 g |
| Wet | 0.36 g (0.36) | 0.51 g (0.52) | 0.69 g (engine) | 0.50 g | 0.87 g |
| Snow | 0.13 g (0.14) | 0.16 g (0.16) | 0.29 g (0.29) | 0.31 g | 0.31 g |

Rear drive gets half as much again as front drive off a dry line, from the
same tyres. On a dry road this 150 kW car has too little power for all-wheel
drive to matter much past walking pace (6.98 s to 100 km/h against rear
drive's 7.23 s); on snow it halves the time to 50 km/h. The on-demand car
beats the fixed split on snow: its clutch sends the rear whatever the front
cannot use, which is close to the ideal share (43% front here), while the
fixed 40 : 60 runs out at the rear first.

**Weight.** Move the slider: at 62% on the front (a hatchback), front drive
launches at 0.50 g on dry and rear drive only 0.53 g; at 42% (mid-engine),
front drive manages 0.35 g and rear drive 0.69 g (all the engine gives). On snow, the 62% car's
front drive (0.16 g) beats its rear drive (0.12 g).

**Corners.** With traction control on a dry road, power makes all four run
wide (72%, 71%, 58% and 59% of the steering's yaw rate, from 95%): the open
differentials let the light inside wheel spin first, whichever axle it is
on, and the all-wheel-drive cars push most because they speed up fastest
(this car understeers more the faster it goes). Turn traction control off
on a wet road and the textbook appears: front drive runs wide (97% → 67%),
rear drive spins. Lifting off tucks every layout in about alike (68% →
80% for front drive, 63% → 77% for rear): what moves then is the weight,
forwards, the same whichever wheels were driven, since a torque converter
gives almost no engine braking.

**Laps.** Dry: 43.48 s front drive, 43.08 s rear, 43.06 s all-wheel, 43.10 s
on demand; wet 46.74 / 46.14 / 46.12 / 46.16 s; snow 77.00 / 76.98 / 75.08 /
75.25 s. The time is lost and won pulling out of the slow corners. On snow
the driver must squeeze the throttle (never more than 1.2 × μ of it): with
the throttle used as on tarmac, the rear-driven cars spin off.

The property tests ([`tests/drive-layouts.test.mjs`](tests/drive-layouts.test.mjs))
check that the wheels' torques add up to the gearbox's output, the split
and the coupling's limits, the launches against the closed forms (within
5%), and the orders above.

## Further reading

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2, on acceleration limited by traction for each layout.
- J. Y. Wong, *Theory of Ground Vehicles*, 4th edition, Wiley (2008),
  chapter 3, on tractive effort and weight transfer.
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on all-wheel
  drive, centre differentials and couplings.
