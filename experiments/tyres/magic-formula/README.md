# Magic Formula

Pacejka's empirical tyre model: not derived from the tyre's physics but
fitted to measurements, with four coefficients that each have a meaning.
The tyre model of most vehicle simulations, from race-car engineering to
driving games.

## The idea

Measured force-against-slip curves of real tyres have a family
resemblance: a straight start, a rounded peak, a gentle fall towards
sliding friction. Pacejka, with Bakker and Nyborg at Volvo and TU Delft in
the late 1980s, found one formula that fits them closely:

    F = D sin(C atan(B s − E (B s − atan(B s))))

- **D** is the **peak**: μ times the load.
- **C** is the **shape**: above 1 the curve peaks and then falls, the
  sooner and further the larger C is (with B = 10 and E = 0.97, at 20° of
  slip angle C = 1.9 keeps 98% of the peak, C = 2.4 keeps 77%); C = 1
  never falls.
- **B** stretches the curve along the slip axis; **B·C·D is the slope at
  zero slip**, the slip stiffness.
- **E** bends the curve near the peak: E close to 1 pushes the peak to
  larger slips and makes it rounder; negative E makes it sharp.

The full model has dozens of further coefficients (how each of these
changes with load, camber and pressure, offsets, the aligning torque);
this one keeps the core and one of them, **load sensitivity**: the peak μ
falls a little as the load rises.

## How it works

[`model.ts`](model.ts) evaluates the formula on the length of the slip
vector (κ, tan α) and points the force along it, so the force fills a
friction circle; D is μ times the load times the load-sensitivity factor
([`../shared/tyre.ts`](../shared/tyre.ts), `peakMu`). With *Show the brush
model* on, the plot draws the [brush model](../brush/README.md) with the
same peak and slope, dashed. The road surfaces' coefficients are the
typical values in MathWorks' Tire-Road Interaction (Magic Formula) block.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sweep, Load, Road, Slip ratio while combining | The rig (see the [linear tyre](../linear/README.md#parameters)) |
| B, C, E | The coefficients above (D comes from the road's μ and the load) |
| Load sensitivity | How much the peak μ falls per nominal load (4 kN) added |
| Show the brush model | Draw the brush model with the same peak and slope, dashed |

Presets: the four surfaces' coefficients, and **The brush model's shape**,
the coefficients that best fit the brush model's curve (B 10.9, C 1.74,
E 1.0; least squares, 1.3% RMS of the peak).

## What to look for

Measured with the defaults (4 kN, dry):

- **Peak and fall**: 4.00 kN at 10.2°, 3.91 kN at 20°. On the wet road the
  peak comes at 5.0° (or 8.8% slip) and a locked wheel keeps only 78% of
  it: wet tarmac's grip falls off sharply once the tyre slides.
- **What C does**: with B = 10 and E = 0.97, raising C from 1.9 to 2.4
  moves the peak in from 10.2° to 5.4° and the force at 20° falls from
  3.91 kN to 3.09 kN.
- **What E does**: E = −1 makes a sharp peak at 5.2° and only 1.82 kN at
  20°.
- **Load sensitivity**: peak 2.15 kN at 2 kN of load (1.075 per newton),
  5.55 kN at 6 kN (0.925 per newton).
- **Combined slip**: at 5° of slip angle, 3.71 kN of cornering force
  rolling freely, 3.32 kN at 5% braking slip, 2.61 kN at 10%, 1.60 kN at
  20% (*Combined*, then change *Slip ratio while combining*).
- **The brush model's shape**: with that preset the two curves lie almost
  on top of each other; the Magic Formula can be fitted to theory as well
  as to measurements.

## Limits

- An empirical fit: its coefficients come from a test rig, and nothing in
  it says why the curve has its shape.
- The same curve for braking and cornering, and an isotropic friction
  circle: real tyres' longitudinal and lateral curves differ, and the
  full model's combined-slip weighting functions shape the circle into an
  ellipse.
- The table's snow and ice curves peak late (at 17° and 21°); they are
  typical values, not measurements of one tyre.
- No aligning torque, camber or speed dependence; at rest it needs a lag
  (`TyreSlip` in [`../shared/tyre.ts`](../shared/tyre.ts)), since the slip
  divides by the speed.

## References

- Egbert Bakker, Lars Nyborg and Hans B. Pacejka, "Tyre Modelling for Use
  in Vehicle Dynamics Studies", SAE 870421 (1987).
- Hans B. Pacejka and Egbert Bakker, "The Magic Formula Tyre Model",
  Vehicle System Dynamics 21, supplement (1992).
- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), chapter 4.
- MathWorks, "Tire-Road Interaction (Magic Formula)", Simscape Driveline
  documentation (the surfaces' coefficients).
