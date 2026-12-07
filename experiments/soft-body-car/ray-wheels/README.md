# Soft Body on Ray Wheels

The car's body is nodes and beams that bend and break; its wheels are the
raycast vehicle's from Game Car Physics. Until it hits something, it
drives like the rigid raycast car.

## The idea

A car's body and its wheels can be simulated in different ways. Here the
body is the node-beam frame every Soft-Body Car shares, but each corner is
the cheapest wheel a game uses: a ray from the top of the strut down to the
ground, a spring and damper for how far the wheel is pushed in, and a tyre
formula for the grip. The body's nodes bend under the springs' pushes and
the tyres' pulls, so they must be stiff enough not to wobble; and only a
crash, where the body's own nodes meet a wall or a pole, tells this car
from a rigid one.

## How it works

[`model.ts`](model.ts), each step, for each corner:

1. **The ray**: from the strut's top (the belt-line node above the axle)
   along the body's own down, to where the wheel would touch the surface
   under it (the kerb, the ramp, the ground). A surface above the strut's
   top is not under it: once the front has crumpled into the wall, the ray
   starts inside the wall and finds nothing (taking the wall's top for the
   road launched the car 4.5 m up).
2. **The strut**: 32 kN/m and 2,400 N s/m, preloaded to carry its corner's
   share of the weight at the built height, with a bump stop after 18 cm;
   its force pushes the strut node up along the body's up.
3. **The tyre**: the Magic Formula of the Tyre Models experiment
   ([`../shared/tyre.ts`](../shared/tyre.ts): combined slip, load
   sensitivity, the relaxation lag), from the hub's floor node's velocity in
   the wheel's frame (the front ones steered up to 0.3 rad) and the wheel's
   rim speed; its force pushes the hub's floor node along the ground.
4. **The spin**: each wheel turns with its own inertia under the drive (the
   automatic gearbox of [`../shared/autobox.ts`](../shared/autobox.ts)
   through open differentials), the brakes and the tyre's torque.

Then the body's beams, the course's contacts and the step are as for every
Soft-Body Car ([`../shared/car.ts`](../shared/car.ts)).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Run | Kerb, ramp and wall; into the pole; clip the pole with the front-left wheel; or a free drive round a 25 m circle |
| Driven wheels | Rear, front, or all four |
| View | The skin, the beams, or the beams coloured by force |
| Physics rate | 2,000 steps a second, or fewer (and it blows up) |
| Slow motion | How many times slower than real time it plays |

## What to look for

- **The cost**: 52 nodes and 242 beams, 50 ms of one core per simulated
  second, a third of the node-wheel cars'.
- **The wall at 54 km/h**: 132 kJ of the body bent for good, six beams
  broken, the bonnet shortened; the wheels, being rays, are untouched.
- **Clip the pole**: the body's front corner crumples, but the wheel keeps
  pointing where it did: hands off, the car runs straight.
- **The kerb**: a ray climbs it in a step (the same as Game Car Physics'
  single ray).
- **Braking** from 40 km/h: 6.9 m to stop.
- **The rate**: stable at 1,000 steps a second; blows up at 750.

## Limits

- The wheels have no mass of their own off the body (it rides on the hub's
  floor node), cannot be hit, bent or burst, and see only the surface under
  them.

## References

- BeamNG documentation, [JBeam beams](https://documentation.beamng.com/modding/vehicle/sections/beams/).
- Hans B. Pacejka, *Tyre and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), on the Magic Formula.
