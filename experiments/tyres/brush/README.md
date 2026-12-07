# Brush Model

The tread as a row of elastic bristles across the contact patch: each one
grips the road until its pull exceeds friction, then slides. The simplest
physical tyre model, and the one that explains why the curve rounds over
and why the steering goes light.

## The idea

Picture the patch from above, the wheel rolling forwards. A bristle (a
piece of tread) touches the road at the front edge undeflected. While it
grips, its tip stays where it landed while its root travels on with the
wheel; with a slip, root and tip part, so the bristle deflects, more and
more the further back it gets:

    deflection = (a − x) · s

for a patch from x = a (front) to x = −a (back) and slip s. Its force is
its stiffness times its deflection, but it cannot exceed friction times
the pressure on it, and the pressure is highest in the middle of the patch
and zero at the edges (taken here as a parabola). Where the growing
deflection meets the falling limit, bristles start to slide, and every one
behind them slides too.

At small slips only the very back slides and the force grows in proportion
to slip. As the slip grows, the sliding zone eats forward from the back,
until at ψ = 1 the whole patch slides and the force is μ Fz. With
ψ = stiffness · slip / (3 μ Fz), the sum comes out in closed form
(Fiala, 1954; Pacejka, chapter 3):

    F = μ Fz (1 − (1 − ψ)³)   for ψ < 1,  μ Fz after

**The aligning torque.** The rear bristles are the most deflected, so the
force acts behind the patch's centre: a third of the half-length behind it
at small slips (the **pneumatic trail**). That turns the wheel back towards
where it is travelling, which is what a driver feels through the steering.
As the sliding zone spreads from the back, the force's centre moves
forward, the trail shrinks, and the torque falls while the force is still
rising:

    Mz = μ Fz a ψ (1 − ψ)³

## How it works

[`model.ts`](model.ts) sums 400 bristles from front to back: each one's
gripping deflection, its friction limit under the parabolic pressure
(scaled so the pressures add up to exactly the load), whichever is smaller,
and the force and moment it carries. Combined slip deflects bristles along
the slip vector, the same stiffness in every direction. The patch view
draws a few of them in three identical rows, root to tip, green where they
grip and orange where they slide, five times larger than life; the dot
behind the centre marks where the force acts. The closed form is in
[`../shared/brush.ts`](../shared/brush.ts), and the tests check that the
sum matches it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sweep, Load, Road, Slip ratio while combining | The rig (see the [linear tyre](../linear/README.md#parameters)) |
| Slip stiffness per newton of load | Sets the bristles' stiffness: a stiffer tread reaches full sliding at a smaller slip |
| Contact length | The patch's length: a longer patch has a longer pneumatic trail, so more aligning torque (the force does not change) |

## What to look for

Measured with the defaults (4 kN, dry, 14 cm patch):

- **The sliding zone moving forward**: 11% of the patch slides at 1°,
  33% at 3°, 67% at 6°, all of it from 9.0°.
- **The torque peaking early**: the aligning torque is largest at 2.25°
  (29.5 N m), when the force is only 2.3 kN, 58% of what the tyre can give.
  By 6° it has fallen to 7 N m and by 8° to nothing, while the force is at
  3.99 kN. The trail at 0.5° is 20.8 mm, close to a third of the 7 cm
  half-length (23 mm); it is already a little shorter because the
  rearmost bristles slide even then.
- **No fall after the peak**: once the whole patch slides, the force stays
  at μFz. Real tyres lose a little (the Magic Formula's peak-then-drop),
  because sliding rubber grips less than resting rubber; the brush model's
  bristles have one friction coefficient.

## Limits

- One friction coefficient for gripping and sliding: no peak, no fall.
- A single row of bristles on a rigid carcass: real tyres' sidewalls and
  belt also bend, which softens the response and moves the peak.
- The parabolic pressure is an idealisation: real patches are flatter in
  the middle and change shape with the slip angle.

## References

- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), chapter 3, the brush model.
- E. Fiala, "Seitenkräfte am rollenden Luftreifen", VDI-Zeitschrift 96
  (1954).
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapter 2, on the aligning torque and steering
  feel.
