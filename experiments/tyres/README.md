# Tyre Models

Every force that steers, brakes or drives a car passes through four patches
of rubber, each about the size of a hand. This experiment puts one tyre on
a test rig, sweeps its slip and plots the force, four ways. It is the
first of the Cars experiments, and the tyre file the others share lives
here ([`shared/tyre.ts`](shared/tyre.ts)).

## The problem

A rolling tyre makes a force only by **slipping**: by moving over the road
a little differently from the way it points and turns.

- **Slip angle α**: the wheel points one way and travels another. Steer
  and the front tyres travel a few degrees off their heading; the tread
  is twisted sideways and pushes the car round the corner.
- **Slip ratio κ = (ωR − v) / v**: the wheel turns faster than it travels
  (driving, κ > 0) or slower (braking, κ < 0; −1 when locked).

Small slips give a force in proportion. Larger slips give less and less
extra, then (on most surfaces) less than the peak, as more of the contact
patch slides. Everything a car does near the limit (understeer, spins,
wheelspin, ABS) follows from the shape of that curve, and from the fact
that grip used for braking is not there for cornering (the **friction
circle**).

## The algorithms

All four run on the same rig ([`shared/rig.ts`](shared/rig.ts)): one tyre,
a load, a road, and a slip that sweeps back and forth. On the left, the
contact patch from above; top right, force against slip at three loads;
bottom right, the friction circle.

| Algorithm | What it is | Slip stiffness | At the limit | Measured (4 kN, dry, 20 m/s) |
|-----------|------------|----------------|--------------|------------------------------|
| [Linear Tyre](linear/README.md) | Force ∝ slip, capped at μFz | Set directly | A corner: all grip, then all sliding | Reaches the cap at 3.0° |
| [Brush Model](brush/README.md) | Elastic bristles across the patch, gripping or sliding | From bristle stiffness | Rounds over and stays at μFz | Full sliding at 9.0°; aligning torque peaks at 2.25° |
| [Magic Formula](magic-formula/README.md) | Pacejka's fitted curve, four coefficients | B·C·D | Peaks, then falls (sliding friction) | Peak 4.0 kN at 10.2°, 3.91 kN at 20° |
| [LuGre Friction](lugre/README.md) | A friction law with a bristle state, put through the patch | σ0·L/2 | Peaks below static friction, depends on speed | 3.04 kN at 20°; 3.42 kN at 1.5 m/s |

At small slips all four agree (the same slope, 19 per unit slip per newton
of load). They part where the patch starts to slide:

| Slip angle | Linear | Brush | Magic Formula | LuGre (20 m/s) |
|------------|--------|-------|---------------|----------------|
| 1° | 1.33 kN | 1.19 kN | 1.28 kN | 1.06 kN |
| 3° | 3.98 kN | 2.81 kN | 3.02 kN | 2.15 kN |
| 6° | 4.00 kN | 3.85 kN | 3.86 kN | 2.72 kN |
| 10° | 4.00 kN | 4.00 kN | 4.00 kN | 2.94 kN |
| 20° | 4.00 kN | 4.00 kN | 3.91 kN | 3.04 kN |

## What to look for

- **The shape of the curve.** Compare the linear tyre's sharp corner with
  the brush's gradual rounding: a car on linear tyres gives no warning
  before it lets go.
- **The sliding zone.** On the brush model, watch the orange (sliding)
  part of the patch grow forward from the rear as the slip rises.
- **The steering going light.** The brush model's aligning torque peaks
  long before the force (at 2.25°, with 58% of the force) and is gone by
  9°. A driver feels the limit coming through the wheel.
- **Load sensitivity.** In the Magic Formula, double the load and the
  peak force does not double: 2.15 kN at 2 kN of load, 5.55 kN at 6 kN.
  This is why a car's balance shifts as weight moves to the outside wheels.
- **The friction circle.** *Combined* sweeps the slip angle while braking
  at a set slip ratio: at 5° the Magic Formula gives 3.71 kN of cornering
  force rolling freely, 2.61 kN at 10% braking slip.
- **Standing still.** LuGre's scenes: on a slope it holds a parked car
  where a slip formula lets it creep; towed with its wheels locked, it
  sticks and slips.

The property tests ([`tests/tyres.test.mjs`](tests/tyres.test.mjs)) check
these claims, including that the brush model's bristles add up to its
closed form and that no model gives more than friction allows.

## The shared tyre

[`shared/tyre.ts`](shared/tyre.ts) is the tyre every Cars experiment uses:
the Magic Formula with four road surfaces, combined slip, load
sensitivity, and `TyreSlip`, a lag on the slips. The slip formulas divide
by the speed, so they are undefined at rest and stiff near it; `TyreSlip`
instead keeps the tread's deflection as a state that follows the slip
after about one relaxation length (0.3 m) of rolling, and at rest acts as
a damped spring (the idea LuGre's bristles carry further). The tests
check that it settles to the plain formula at speed and holds a braked
car still on a 20% slope.

## Further reading

- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012): chapter 3 for the brush model, chapter 4
  for the Magic Formula.
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995): chapter 2, tyres from a driver's point of view.
- Carlos Canudas de Wit, Panagiotis Tsiotras, Efstathios Velenis, Michel
  Basset and Gérard Gissinger, "Dynamic Friction Models for Road/Tire
  Longitudinal Interaction", Vehicle System Dynamics 39 (2003).
- J. E. Bernard and C. L. Clover, "Tire Modeling for Low-Speed and
  High-Speed Calculations", SAE 950311 (1995).
