# Crash and Crumple Zones

A car driven into a rigid wall, seen from the side in slow motion. The same
car three ways: as one rigid body, as a frame of springy beams, and as beams
that bend for good and break, the way BeamNG builds its cars. What the
cabin feels, and where the car's energy goes, are the whole story.

## The problem

A 1400 kg car at 56 km/h carries 170 kJ. Stopping it against a wall means
taking all of that away, and the force that does it acts over some
distance d: the mean deceleration is v² / (2d). Stop the cabin over 2 cm
and it sees hundreds of g; over 70 cm, about 18 g. A crumple zone is a
part of the car built to give that distance: to fold at a steady, chosen
force, turning the energy into bent metal, while the cabin, much stronger,
keeps its shape.

The car ([`shared/truss.ts`](shared/truss.ts)) is 28 nodes and 71 beams in
a side view: a floor and a belt line from nose to tail, a roof over the
cabin, posts and diagonals in every bay. Its front 1.25 m is the crumple
zone, the cabin and the firewall bay ahead of it a stiff cage, the rear in
between. It stands on two tyres (one per axle) and settles on them at rest
before it is launched. Every model is stepped at 0.05 ms and keeps an
account of every joule: what is moving, what is stored in springs, and
what has gone (to damping, plastic bending, broken beams, the impact or
friction). The account balances to 0.4%.

## The algorithms

| Algorithm | Beams | At 56 km/h: peak (3 ms) | Crush | Rebound |
|-----------|-------|-------------------------|-------|---------|
| [Rigid Body](rigid/README.md) | none: one body, one impulse | 634 g | 0 | 11 km/h (e = 0.2) |
| [Elastic Beams](elastic/README.md) | spring and damper | 196 g | 9 cm, springs back | 45 km/h |
| [Elastic-Plastic Beams](plastic/README.md) | spring, damper, deform, break | 47 g | 69 cm, stays | 5 km/h |

The peak is the cabin's deceleration averaged over 3 ms, the length of
pulse that crash standards treat as sustained (the "3 ms clip" of an
occupant's chest deceleration): briefer spikes count for less.

## What to look for

- **The deceleration trace.** The rigid car's is one spike as tall as the
  window lets it be; the elastic car's a tall hump of about 15 ms; the
  crumpling car's a long, lower plateau over about 100 ms, the same area
  (the same change of speed) spread out.
- **Where the energy went.** The rigid car's vanishes into "the impact";
  the elastic car's stays mostly "moving" (it bounces off at 80% of its
  speed); the crumpling car's goes 78% into "bent for good".
- **The beams' colours.** Blue is squeezed, red stretched; a yielding beam
  holds at its deform force while the car pushes through it, and is drawn
  thicker once it has bent for good.
- **Speed against the crumple zone** (Elastic-Plastic, the 90 km/h preset):
  at 30 and 56 km/h the peak is about the same (45 and 47 g), set by the
  force the front yields at, and only the crush grows. At 90 km/h the zone
  runs out: the cabin itself meets the wall, the peak jumps to 125 g, and
  beams break.

## Limits

- Two dimensions: a side view, so a full-width hit only. An offset crash
  or a pole needs the third dimension (the Soft-Body Car experiment).
- The beams carry only force along their length, so a panel cannot
  buckle sideways as sheet metal does: the folding comes from the frame's
  bays collapsing. The car's nodes meet the wall and the ground, not each
  other.
- The car is the lab's own simple frame, not a real car's structure; its
  numbers show the trend, not a crash rating.

## Further reading

- Matthew Huang, *Vehicle Crash Mechanics*, CRC Press (2002): crash
  pulses, lumped-mass models, and why the cabin's deceleration matters.
- M. M. Kamal, "Analysis and Simulation of Vehicle to Barrier Impact",
  SAE Technical Paper 700414 (1970): the first lumped mass-and-spring crash
  model.
- BeamNG, [JBeam beams](https://documentation.beamng.com/modding/vehicle/sections/beams/):
  the four numbers each beam carries.
