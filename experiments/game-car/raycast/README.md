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

**The body's own contact.** The rays are cast down the body's own axis, so
they hold it up only while it is the right way up: rolled past its side,
they point at the sky. So the body meets the ground too, as a game's
chassis collider does: sixteen points of its shell (the corners and the
middles of the long edges of the box the view draws, and the cabin's roof)
are tested against the ground each step. Each point under it is a contact
solved like the wheels' friction, by sequential impulses: whatever stops
it going further in (never pulling; a hit faster than 2 m/s bounces at
15%), and whatever stops it sliding, up to half that impulse (body panels
scraping, μ 0.5). What is still under the ground after the step is pushed
out by moving the body, not by speeding it up, so the push adds no energy.
Upright, the sills ride 0.30 m above the ground; the hull touches only
when the springs bottom out or the car rolls over.

## How it works

[`model.ts`](model.ts): the springs (forces at the mounts), the body's
velocities under them and gravity, the friction impulses, the hull's
impulses, the motion, then the hull pushed out of the ground; the rays in
[`../shared/rays.ts`](../shared/rays.ts) (each found by bisection along the
ray against the height field); the hull in
[`../shared/hull.ts`](../shared/hull.ts) (`collide` before the motion,
`separate` after, the latter a position change through `Body.shift`); the
rigid body in [`../shared/rigid.ts`](../shared/rigid.ts) (its spin by
Euler's equations in its own axes).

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
- **Rolled over** (cut across the inside of the banked end, or slide off
  its outside, where the bank meets the ground beyond in a 2 m
  embankment): it comes to rest on its roof or side, its wheels hanging,
  and the panel says so; R puts it back at the start.
- It laps in 28.9 s, within 0.9 m of the line, for 20 ms a simulated
  second (92 with the fan; the hull adds about a tenth). Its bumper
  touches the ground twice a lap, at the foot of the ramp and on the
  nose-down landing, for a few milliseconds each.

## Limits

- No tyre: the car grips fully until it slides fully, and drifts are hard
  to hold; games add tuned curves on top.
- The wheels are drawn where the rays put them; they have no mass, so the
  car's weight is all on its springs.
- The hull is sixteen points, not a solid: a ridge narrower than the gap
  between two could pass between them. And the ground is a height field,
  so its sheer steps (the ramp's sides and its drop, faced the wrong way)
  have no face to hit: a body driven into one is pushed up onto it, no
  faster than 5 m/s, instead of being stopped.

## References

- Erin Catto, "Iterative Dynamics with Temporal Coherence", Game
  Developers Conference (2005), on sequential impulses.
- Marco Monster, "Car Physics for Games" (2003).
