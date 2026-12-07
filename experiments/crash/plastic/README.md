# Elastic-Plastic Beams

Beams with the four numbers BeamNG gives each of its beams: a spring, a
damper, the force at which the beam bends for good, and the force at which
it breaks. The front of the car crumples.

## The idea

Metal is springy up to a point and then flows: push past its yield force
and it keeps the new shape, and the work done is turned into heat. A
crumple zone is built from parts that yield at a chosen force. While they
fold, the force on the cabin stays near that value, so the cabin slows at a
steady rate over the whole length the front crushes, and the energy goes
into the bent metal instead of coming back as a bounce.

BeamNG's JBeam format gives every beam these numbers as `beamSpring`
(stiffness, N/m), `beamDamp` (N s/m), `beamDeform` (the force, N, that
deforms it permanently) and `beamStrength` (the force, N, at which it
breaks). This model uses the same four, with the stiffness written per
unit of strain (EA, in N) so that a beam's length does not change its
character.

## How it works

The node-beam car is [`../shared/truss.ts`](../shared/truss.ts); this
model ([`model.ts`](model.ts)) chooses the numbers:

| Zone | Stiffness EA | Damping | Deform | Break |
|------|--------------|---------|--------|-------|
| Crumple zone (front 1.25 m) | 14 MN | 1500 N s | 130 kN (the slider) | 3 × deform |
| Cabin | 50 MN | 1500 N s | 400 kN | 600 kN |
| Rear | 30 MN | 1500 N s | 150 kN | 300 kN |

Each step, for each beam (`step` in `truss.ts`):

1. the spring force is EA (L − L₀)/L₀ from its current rest length L₀;
2. if that passes the deform force, the rest length is moved, so that the
   force sits at the limit: L₀ = L / (1 + F_deform/EA). The work, F_deform
   times the change of L₀, is counted as "bent for good";
3. the damping force is added; if the total passes the break force, or the
   rest length has flowed more than half its first length either way, the
   beam breaks: it is removed, and what it stored is counted as lost.

The deform force caps a yielding beam's pull, so without the length limit
a beam could stretch forever without ever reaching its break force
(BeamNG has deform limits, and length ratios at which some kinds of beam
break, for the same reason).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Speed | How fast it hits the wall (km/h) |
| Slow motion | How many times slower than real time it plays |
| Crumple zone's yield force | The force (kN) at which the front's beams bend for good |

## What to look for

- At 56 km/h the cabin's deceleration rises to 47 g (3 ms average) and
  then holds a ragged plateau, about 100 ms long; the front crushes by
  69 cm and the car bounces back at only 5 km/h.
- The mean deceleration agrees with v² / (2 × crush): 15.6 g from the time
  it took to stop, 17.8 g from the crush.
- 78% of the 170 kJ ends up "bent for good"; damping takes most of the
  rest.
- **The yield force sets the peak, not the speed**: 45 g at 30 km/h
  (crush 14 cm), 47 g at 56 km/h (69 cm). At 90 km/h (the preset) the
  crumple zone runs out at 125 cm, the stiff cabin meets the wall, the
  peak jumps to 125 g, seven beams break and the car bounces at 24 km/h.
- **Stiff against soft** (the presets): a 300 kN front crushes 24 cm and
  peaks at 96 g; a 60 kN front crushes 110 cm and peaks at 32 g. A
  crumple zone is a trade of length for g.

## Limits

- The beams carry force along their length only; real sheet metal
  buckles, folds and tears in ways a frame of rods can only suggest.
- The yield is perfectly plastic (no hardening as the metal is worked),
  the same in tension and compression.
- Two dimensions, full-width hits only; no node meets another node.

## References

- BeamNG, [JBeam beams](https://documentation.beamng.com/modding/vehicle/sections/beams/):
  `beamSpring`, `beamDamp`, `beamDeform`, `beamStrength`, and the deform
  limits.
- Matthew Huang, *Vehicle Crash Mechanics*, CRC Press (2002).
- Norman Jones, *Structural Impact*, 2nd edition, Cambridge University
  Press (2012), on plastic collapse of structures under impact.
