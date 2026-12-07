# Differentials

Round a corner the outside wheel travels further than the inside one, so
the two wheels of a driven axle must be free to turn at different speeds;
but the engine's torque has to reach both. The differential is how an axle
shares it, four ways, on the reference car's driven rear axle.

## The problem

Join the wheels solid and they cannot turn at different speeds: in a
corner one of them scrubs. Let them turn freely with equal torque (the
open differential's bevel gears) and a wheel can only take as much torque
as its own tyre can push: when one wheel is on ice, or lifted in a tight
corner, it spins, takes almost nothing, and gives its partner the same
almost nothing. Everything else is a compromise between the two, or a
controller choosing.

## The algorithms

All four share the car ([`shared/fourwheel.ts`](shared/fourwheel.ts):
Vehicle Handling's two-track model with a road surface under each wheel),
the engine and automatic gearbox upstream
([`shared/autobox.ts`](shared/autobox.ts): Transmissions' engine and torque
converter, six gears changed instantly, a 3.15 final drive), the rear drive
([`shared/rear.ts`](shared/rear.ts)), the scenes
([`shared/scenes.ts`](shared/scenes.ts)) and the view
([`shared/world.ts`](shared/world.ts)). Each algorithm's `model.ts` is the
split.

| Algorithm | The rule | Split-μ launch: 5 s after pulling away | Tight turn: circle (geometry 4.70 m) | Hairpin exit: ran wide |
|-----------|----------|------------------------|--------------------------------------|------------------------|
| [Open](open/README.md) | Equal torque | 9 km/h, 6 m | 4.72 m, no wind-up | 1.01 m |
| [Locked](locked/README.md) | Equal speed | 26 km/h, 16 m | 5.04 m, 1769 N m of wind-up | 1.13 m |
| [Limited-Slip](limited-slip/README.md) | Clutches limit the difference | 21 km/h, 14 m | 4.74 m, 153 N m | 1.25 m |
| [Torque Vectoring](torque-vectoring/README.md) | A controller chooses | 26 km/h, 16 m | 4.76 m, 342 N m | 0.60 m |

(Split-μ at 35% throttle, the hairpin at 50%, dry, as each scene reports
them when it finishes; the tests check the orders.)

## The scenes

- **Split-μ launch**: the left lane is ice, so the left wheels are on ice
  and the right on dry tarmac; a steady throttle from rest. The open
  differential's left wheel spins up (105 km/h faster than the car) and
  the car crawls; the others push off the dry wheel.
- **Tight turn**: full lock (30°) at walking pace for 20 s. The open
  differential turns the geometry's circle; the locked one winds its axle
  up (the inside wheel braked, the outside driven), scrubs the tyres
  (marks all round) and turns a circle 7% wider.
- **Hairpin exit**: a 14 m hairpin entered at 0.8 of the grip, the throttle
  set from the apex. Torque vectoring keeps the tightest line; at full
  throttle the locked and limited-slip cars' tails step out, which a
  driver must catch (the script cannot).

The throttle is held (no traction control): at full throttle this car's
150 kW, doubled by the converter at the launch, spins any rear wheel
whatever the differential, which hides the difference. The panel on the
left shows each wheel's friction circle (sized by the wheel's load), drive
torque and slip; the chart on the right, the driven wheels' speed against
the car's.

## What to look for

- The **split-μ launch** with the open differential: the left wheel's
  speed (the chart) climbs away while the right one's stays with the car;
  both get the same 116 N m (the wheels panel).
- The **tight turn** with the locked one: the rear wheels' torques of
  opposite sign; the black ring of scrubbed rubber.
- **Limited-slip**: raise *Locking* towards 100% and it behaves more and
  more like the locked one, in the launch and in the turn.
- **Torque vectoring**: the torque bars favour the outside wheel on the way
  out of the hairpin; set its gain to zero and it becomes an open
  differential that only stops a wheel spinning.

The property tests ([`tests/differentials.test.mjs`](tests/differentials.test.mjs))
check the rules (equal torque, equal speed, the limited-slip's bound and
its power balance, the clutch's heat) and the orders above.

## Further reading

- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapter 20, on differentials.
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2.
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on
  differentials and limited-slip differentials.
