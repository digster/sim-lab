# Rigid-body wheels on XPBD joints: an unfinished attempt

Not part of the library (this folder has no `algorithm.toml`). The plan
for Game Car Physics had a fourth algorithm: the chassis and four wheels as
five rigid bodies, each wheel held by a sliding joint (the spring along
it) and a hinge, touching the ground itself with friction solved as a
contact, in extended position-based dynamics (Müller, Macklin, Chentanez,
Jeschke and Kim, 2020). The plan said that if it could not be made to
drive stably, the work would stop there and report what was tried. It
could not, in the time given; [`model.ts`](model.ts) is the last version.

## What works

- At rest it sits at the same height as the raycast cars (0.5485 m, the
  springs' sag under the body), with the joints' errors under 0.01 mm.
- It drives straight, brakes, and turns gently with the right yaw rate
  (0.40 rad/s at 4.8° of lock and 44 km/h, against the kinematic 0.39).
- With friction budgeted from the wheels' loads (below), a car parked
  across a slope holds up to the friction angle and slides beyond it at
  the rate theory gives, and in a steering ramp at 100 km/h it slides at
  0.87 g instead of rolling.

## What was tried, and what failed

1. **Friction as published** (static friction in the position pass, all or
   nothing, judged against the wheel's own push; dynamic friction in the
   velocity pass). The wheel weighs a thirty-first of the chassis and is
   held to it rigidly across the road, so the static test, which sees only
   the wheel, almost never limits: the car cornered at 1.9 g on tyres with
   a friction coefficient of 1 and rolled over.
2. **Several passes**, the friction's pushes added up against μ times the
   normal's. The normal pushes inflate too (the joint keeps pressing the
   light wheel back into the ground each pass): still over the limit.
3. **Friction through the joint**: the push applied to the chassis and
   wheel together, the wheel's mass lumped in, its along-road part also
   spinning the wheel. Still held beyond the friction angle; exploded in
   the steering ramp.
4. **The budget from the wheels' loads** (spring force and weight, as the
   raycast car does) instead of the normal pushes: the static and dynamic
   passes each spent the whole budget, twice the friction.
5. **One budget for both passes**: the slope and steering tests now
   correct, as above.
6. **On the circuit**, the wheels ride 1 to 9 mm above the road as it
   falls away beneath them (the push out of the ground leaves a separating
   speed), so most substeps have no contact and no grip: the car runs wide
   out of the banked end and leaves the circuit. A 5 mm contact margin was
   not enough; taking away the push's separating speed (as the paper's
   restitution step does) made the car flip.
7. A 12 cm kerb at 75 km/h launches the rigid wheels (no tyre to
   compress) and the car flies 0.6 m.

## What a next attempt might try

- Treat each wheel's sliding joint and hinge as reduced coordinates (the
  wheel's travel and spin on the chassis) rather than two more bodies, so
  friction acts on the chassis directly.
- A tyre's radial stiffness (a compliant contact) instead of a rigid rim.
- More substeps and passes, at the cost of speed (it already runs at a
  quarter of real time in Node).
