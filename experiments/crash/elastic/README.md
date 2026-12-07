# Elastic Beams

The car as point masses (nodes) joined by spring-dampers (beams) that never
give: it squashes against the wall and springs back off it.

## The idea

Give the car a structure and the wall no longer has to stop it in an
instant: the nose stops, the beams behind it squeeze, and their force slows
the rest of the car over the distance they compress. That is already far
gentler than a rigid body's impulse. But a spring gives back what it
takes: the energy goes into the beams and comes straight out again, so the
car leaves the wall at most of the speed it arrived with, and the cabin is
shaken twice, once going in and once coming out.

## How it works

The node-beam car is [`../shared/truss.ts`](../shared/truss.ts); this
model ([`model.ts`](model.ts)) gives every beam a stiffness and a little
damping and no limits. Each step:

1. every beam's force is its stiffness times its strain,
   EA (L − L₀)/L₀ (the crumple zone 14 MN, the cabin 50 MN, the rear
   30 MN), plus a damping force 1500 N s times its strain rate, along the
   beam;
2. the wall pushes any node past its face back with a stiff spring and
   damper, and the ground holds up the tyres and any node that reaches it;
3. the nodes move (semi-implicit Euler, 0.05 ms steps).

The step has to be short: an explicit integrator is stable only while the
step is under 2/ω for the stiffest beam on the lightest node. This car
holds its energy at 0.5 ms and blows up at 0.6 ms.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Speed | How fast it hits the wall (km/h) |
| Slow motion | How many times slower than real time it plays |

## What to look for

- At 56 km/h the cabin peaks at 196 g (3 ms average) in a hump about 15 ms
  long, and the car bounces off at 45 km/h, 80% of its speed (26 of 30 km/h
  at 30, 63 of 90 at 90).
- The beams flash blue and red as the squeeze runs back through the frame,
  then the car leaves pitching nose down, still ringing.
- It keeps its shape: the most it crushes is 9 cm, and it all comes back.
- Where the energy went: most is still "moving"; damping takes a share.

## Limits

- No beam ever yields or breaks, so this is a car made of rubber: right
  for small knocks, wrong for any real crash.
- Two dimensions, full-width hits only.

## References

- M. M. Kamal, "Analysis and Simulation of Vehicle to Barrier Impact",
  SAE Technical Paper 700414 (1970).
- Andrew Witkin and David Baraff, "Physically Based Modeling",
  SIGGRAPH course notes (2001), on mass-spring systems and their step
  limits.
