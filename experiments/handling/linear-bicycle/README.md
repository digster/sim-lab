# Linear Bicycle

The classic model of vehicle handling: one wheel per axle, each with a
linear tyre. It explains understeer, how a car's yaw answers the steering,
and why an oversteering car spins above a critical speed. It has no limit
to its grip.

## The idea

Each axle makes a lateral force in proportion to its slip angle:

    αf = δ − (v + a r) / u,       αr = −(v − b r) / u
    Fyf = Cf αf,                   Fyr = Cr αr
    m (v' + u r) = Fyf + Fyr,      Iz r' = a Fyf − b Fyr

for forward speed u, sideways speed v and yaw rate r. Cf and Cr are the
axles' **cornering stiffnesses**. In a steady turn of radius R at lateral
acceleration ay these give

    δ = L / R + K ay,   K = (m / L) (b / Cf − a / Cr)

The **understeer gradient** K is the extra steering the car needs per unit
of lateral acceleration. K > 0: understeer; the steady yaw rate for a
steer, u δ / (L + K u²), rises with speed up to the **characteristic
speed** √(L/K), then falls. K < 0: oversteer; at the **critical speed**
√(−L/K) the yaw rate per steer becomes infinite, and above it the car is
unstable.

## How it works

[`model.ts`](model.ts) integrates the equations above with the drive as a
force at the rear. Cf and Cr come from the shared tyre: its slope at zero
slip (B·C·D) at each axle's static load, times the axle's stiffness factor
(and the rear's 10% extra grip). So this model is exactly the nonlinear
models' small-slip limit, which the tests check. The slip angles divide by
u, so below 2 m/s it uses 2 m/s.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Manoeuvre, Road, Test speed, Step steer angle, Sine with dwell amplitude | See the [experiment](../README.md) |
| Front / rear tyre stiffness factor | Scale each axle's cornering stiffness: softer fronts mean more understeer |

Presets: **Oversteering car** (front 1.0, rear 0.6: K < 0, critical speed
113 km/h, with a 0.5° step steer at 125 km/h) and **Neutral steer** (front
1.11: K = 0).

## What to look for

With the defaults, Cf = 96 kN/rad and Cr = 142 kN/rad, so K = 2.8 × 10⁻³
rad per m/s² (1.57° per g of lateral acceleration) and the characteristic
speed is 110 km/h.

- **Step steer** at 80 km/h: the yaw rate settles at 11.2°/s, as
  u δ / (L + K u²) says, against the 17.1°/s the steering asks for: the
  car understeers. It overshoots by 4% on the way.
- **The oversteering car** (preset): at 125 km/h, above its critical
  speed, a 0.5° step makes the sideslip grow exponentially (more than
  threefold from 1.5 s to 3 s) until the car has slowed below 113 km/h.
  At 0.9 of the critical speed the same steer settles.
- **No limit**: on the skidpad it holds 2.09 g at 103 km/h when the run's
  minute is up; the tyres panel shows the forces far outside their
  friction circles (red).
- **The sine with dwell** never troubles it: the linear model always
  recovers.

## Limits

- Linear tyres: right up to about half the grip, wrong beyond. No limit
  understeer, no spins at the limit, no drifts.
- Constant speed in the analysis; here the speed changes but the model
  knows no weight transfer.
- Small angles: it uses atan for the slip angles, but the theory is for
  small ones.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 6.
- Rajesh Rajamani, *Vehicle Dynamics and Control*, 2nd edition, Springer
  (2012), section 2.3.
- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), chapter 1.
- P. Riekert and T. E. Schunck, "Zur Fahrmechanik des gummibereiften
  Kraftfahrzeugs", Ingenieur-Archiv 11 (1940): the model's origin.
