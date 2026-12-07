# Rigid Body

The car as one rigid body, as most game engines treat a car: it cannot
bend, so it meets the wall with one impulse and bounces.

## The idea

A rigid body has no way to stop gradually: nothing in it can move relative
to anything else, so the moment its nose touches the wall its speed there
must change at once. Physics engines do exactly that. They apply an
impulse, a change of momentum in a single step, sized so that the contact
point leaves at e times the speed it arrived with, where e is the
**coefficient of restitution**: 0 for a dead stop, 1 for a perfect bounce.
The energy that does not come back, ½ m v² (1 − e²) for a head-on hit, is
gone. Nothing in the model says where (a real car's would go into bending
and heat); e stands for all of it.

## How it works

[`model.ts`](model.ts): `RigidCar` uses the same nodes as the beam cars,
held in one shape, and moves them as a body with a centre of mass, a
velocity, an angle and a spin.

1. Each step, gravity and the ground (the tyres' springs, and any node
   scraping) are summed into a force and a torque about the centre of
   mass, and the body is stepped (semi-implicit Euler).
2. If any node is past the wall's face, the nodes there are taken as one
   contact at their centre, r from the centre of mass. If that point is
   moving into the wall at speed u, the impulse
   j = (1 + e) u / (1/m + r_y² / I) along the wall's normal is applied to
   the body's speed and spin, and the body is moved back out of the wall.
3. The kinetic energy the impulse removed is counted as "the impact".

## Parameters

| Parameter | Effect |
|-----------|--------|
| Speed | How fast it hits the wall (km/h) |
| Slow motion | How many times slower than real time it plays |
| Restitution e | The share of its speed it leaves with: 0 stops dead, 1 bounces back at full speed |

## What to look for

- The deceleration is one spike. Averaged over 3 ms it reads 634 g at
  56 km/h with e = 0.2 (340 g at 30 km/h, 1019 g at 90): as an impulse its
  true peak is unbounded, and the number is set only by the window, or by
  the step (here 0.05 ms, which would give 38,000 g).
- It leaves at e times its speed, 11.2 km/h for e = 0.2; with e = 1 it
  keeps every joule, with e = 0 it loses them all at once.
- The car never changes shape: "crushed" stays at 0.

## Limits

- One contact point and one impulse: no account of how the force builds
  and falls during the hit, which is what decides what the occupants feel.
- Restitution is an input, not a result. The beam models produce their own
  bounce from how the car is built.

## References

- Brian Mirtich, *Impulse-based Dynamic Simulation of Rigid Body Systems*,
  PhD thesis, University of California, Berkeley (1996).
- David Baraff, "Physically Based Modeling: Rigid Body Simulation",
  SIGGRAPH course notes (2001), on collision impulses.
