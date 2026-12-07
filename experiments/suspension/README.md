# Suspension

Springs and dampers between the body and the wheels do two jobs that pull
against each other: keep the body still (comfort) and keep the tyres
pressed on the road (road holding: a tyre's grip follows its load). Four
models of growing size: one corner, one corner with a controlled damper,
one side of the car, and the whole car in 3D.

## The problem

A car on its suspension is masses on springs, and masses on springs
resonate. The body bounces on the suspension springs about once a second;
the wheels hop on the tyres (much stiffer springs) about twelve times a
second. A road shakes the car at every frequency at once (speed over
wavelength): between the two resonances the springs isolate the body
well, at them the car rings unless damped. The damper decides how much it
rings, and in doing so passes more of the road through between them. The
side view adds pitch, the front and rear meeting each bump a wheelbase
apart; the whole car adds roll, and the anti-roll bars that set how much
the body leans in a bend and which axle takes the load across.

## The algorithms

| Algorithm | Model | What it shows |
|-----------|-------|---------------|
| [Quarter Car](quarter-car/README.md) | One corner: body, spring, damper, wheel, tyre | The two resonances, the frequency response, the damping trade |
| [Skyhook](skyhook/README.md) | The same with a semi-active damper, beside the passive one | 30% less body acceleration on a rough road, paid for in road holding |
| [Half Car](half-car/README.md) | One side: heave and pitch on two corners | Olley's rule: a softer front pitches 31% less on a rough road |
| [Full Car in 3D](full-car/README.md) | The whole car: heave, pitch, roll, four wheels, anti-roll bars | Steady roll in a bend, load transfer, bars over one-sided bumps |

The quarter cars share their model ([`shared/quarter.ts`](shared/quarter.ts):
two masses, fourth-order Runge-Kutta at 0.5 ms, the exact transfer
functions), their sketch ([`shared/sketch.ts`](shared/sketch.ts)) and, with
the half car, the roads ([`shared/road.ts`](shared/road.ts)): a 7 cm speed
bump, a 5 cm pothole, a frequency sweep from 0.5 to 20 Hz, and a random road
with the spectrum of ISO 8608 class C (an old, worn road). The full car has
its own roads: a twisting one, a steady 60 m bend, bumps under one side.

The reference corner is the reference car's front one: 320 kg of body over
a 40 kg wheel, a 200 kN/m tyre, a spring for 1.2 Hz and a damper at 0.3 of
critical. The movements are drawn magnified (three times; roll and pitch
twice in 3D).

## What to look for

On the rough road at 80 km/h (RMS values):

| Corner | Body acceleration | Tyre load | Suspension travel |
|--------|-------------------|-----------|-------------------|
| Passive, ζ 0.1 | 1.35 m/s² | ±36.1% | 20.1 mm |
| Passive, ζ 0.3 | 1.42 m/s² | ±23.9% | 11.8 mm |
| Passive, ζ 0.7 | 1.95 m/s² | ±23.1% | 7.7 mm |
| Skyhook, ζsky 1 | 1.00 m/s² | ±33.5% | 12.1 mm |

- **The damping trade**: soft damping is barely more comfortable than
  medium but lets the tyre's load swing half as much again and the wheels
  travel twice as far; hard damping holds the road no better and shakes
  the body more.
- **Skyhook** beats every passive damper on comfort, and loses road
  holding: it damps the body, not the wheel.
- **The half car**: with the front's ride frequency below the rear's
  (1.1 against 1.3 Hz), the car pitches at 1.69°/s RMS on the rough road;
  reversed, 2.46°/s.
- **The full car** in a 60 m bend at 70 km/h (0.64 g) rolls 3.05°, as the
  formula says; without anti-roll bars 6.00°, with stiff ones 1.45°. The
  front axle takes the share of the load transfer that it has of the roll
  stiffness (59% with the default bars).

The property tests ([`tests/suspension.test.mjs`](tests/suspension.test.mjs))
check the quarter car against its transfer function (within 1.5% from 0.6
to 18 Hz), the half car against two quarter cars, the steady roll against
its formula, and the effects above.

## Further reading

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 5, on ride.
- Dean Karnopp, Michael J. Crosby and R. A. Harwood, "Vibration Control
  Using Semi-Active Force Generators", *Journal of Engineering for
  Industry* 96 (1974), on skyhook damping.
- ISO 8608, *Mechanical vibration: Road surface profiles, reporting of
  measured data*, on road roughness classes.
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), on roll stiffness and load transfer.
