# Raycast Vehicle

One rigid body on four suspension rays, with friction as impulses: the
model most driving games ship, from the physics engines' vehicle classes
to many open-world games.

## The idea

The car is a single rigid body (position, orientation, velocity, spin, a
box's inertia). Each wheel is a ray cast down the suspension's axis from
its mount: where it meets the ground, a wheel's radius above, the wheel
sits, and the spring and damper push the body up at the mount by how far
that is from the spring's rest length. The wheels have no mass and no spin
of their own.

Friction is worked out each step as impulses at each contact point:

- **sideways**: whatever impulse stops the point sliding sideways (the
  body's effective mass there times its sideways speed);
- **along**: the drive (rear wheels), or the brakes up to what stops the
  point; the handbrake locks the rear wheels;

both together kept inside the friction circle (μ times the wheel's load
times the step). Four passes over the wheels (sequential impulses) let each
contact see what the others did. A wheel holds until its circle is full,
then slides. There is no tyre model: no slip curve, no load sensitivity.

**One ray or a fan.** One ray finds only the ground under the wheel's
centre, so a kerb is nothing until the centre is over it, and then the
wheel jumps up onto it in a single step. A fan of rays at angles round the
wheel's lower half treats it as a circle: the front of the circle meets the
kerb's edge first and the wheel rolls up.

## How it works

[`model.ts`](model.ts): the springs (forces at the mounts), the body's
velocities under them and gravity, the friction impulses, then the motion;
the rays in [`../shared/rays.ts`](../shared/rays.ts) (each found by bisection
along the ray against the height field); the rigid body in
[`../shared/rigid.ts`](../shared/rigid.ts) (its spin by Euler's equations in
its own axes).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Start | Where the car starts |
| Wheel contact | One ray, or a fan of nine rays 15° apart |

Presets: over the kerb with one ray and with a fan; over the ramp.

## What to look for

- **At rest** it sits 0.549 m up, the springs' sag under the body (the
  test checks it).
- **The ramp**: 0.41 s in the air at 80 km/h, its wheels hanging at full
  travel, its centre on the ballistic arc (within the air's drag).
- **The kerb**: one ray lifts the front wheel 12 cm in one step; the fan,
  no more than 4.9 cm a step.
- **A slope**: braked, it holds on a gradient of 0.6 and slides on 1.3
  (μ = 1).
- It laps in 28.8 s, within 0.9 m of the line, for 20 ms a simulated
  second (92 with the fan).

## Limits

- No tyre: the car grips fully until it slides fully, and drifts are hard
  to hold; games add tuned curves on top.
- The wheels are drawn where the rays put them; they have no mass, so the
  car's weight is all on its springs.

## References

- Erin Catto, "Iterative Dynamics with Temporal Coherence", Game
  Developers Conference (2005), on sequential impulses.
- Marco Monster, "Car Physics for Games" (2003).
