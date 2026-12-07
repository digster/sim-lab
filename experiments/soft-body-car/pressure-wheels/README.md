# Pressure Wheels

The beam suspension and node wheels, with tyres held up by air: the
pressure decides how far the tread flattens over the road, and a tread
pinched against its rim bursts the tyre.

## The idea

A real tyre carries its load with air: the tread is pushed out by the
pressure, and where it is flattened against the road the air pushes down
on the flat part, so the patch grows until its area times the pressure
holds the load. Lower the pressure and the patch grows; too low, and a
kerb pinches the tread against the rim and cuts it. BeamNG's pressure
wheels push on their tyres' triangles with the air pressure; this wheel
pushes on its tread the same way.

## How it works

The wheel is [`../shared/wheel.ts`](../shared/wheel.ts), on the corners of
[`../shared/corners.ts`](../shared/corners.ts) (see
[Beam Suspension and Node Wheels](../node-wheels/README.md)), with:

- **the air**: its energy is −p V, with V each side's ring's area seen
  along the axle times half the tread's width, so each tread node is
  pushed by p times the gradient of V: outwards, by p (w/2) times half the
  distance between its neighbours (`air`). As the gradient of an energy,
  the push does no work round a turn of the wheel. (The first version
  spread each face's p A over its four corners, which is not a gradient:
  the freely rolling wheel drove itself along at 190 N.)
- **a taut tread**: its ring of beams (600 kN/m) is built short by the
  stretch the air puts in it, so the tyre keeps its size at the pressure;
- **soft spokes** in each side's plane (12 kN/m) and firmer ones across to
  the other side (30 kN/m), which keep the tread square to the axle (with
  soft ones there, a landing rolled the tread over its hub);
- **a rim** of SUPPORT beams at 0.7 of the radius: when one is squeezed
  past 3.6 kN the tread is pinched and the tyre bursts; the pressure leaks
  away in a few hundredths of a second and the car rolls on, on its rims.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Run | Kerb, ramp and wall; into the pole; clip the pole with the front-left wheel; or a free drive round a 25 m circle |
| Driven wheels | Rear, front, or all four |
| View | The skin, the beams, or the beams coloured by force |
| Physics rate | 2,000 steps a second, or fewer (and it blows up) |
| Slow motion | How many times slower than real time it plays |
| Tyre pressure | 10 to 50 psi (30 by default) |

## What to look for

- **The pressure**, standing under 3,400 N: at 15, 30 and 45 psi the hub
  sinks 3.0, 2.6 and 2.4 cm, on 3.8, 3.0 and 2.2 tread nodes.
- **The kerb at 55 km/h**: the hardest pinch against a rim is 3.2 kN at
  30 psi, which the tyres survive, and 4.1 kN at 20 psi (the preset), which
  bursts all four. The car drives on, through the jump and into the wall.
- **Grip** on the tyre rig: driving 0.84, 0.93, 0.98, 1.00 and 1.00 of the
  load at 2, 5, 10, 20 and 50% slip (stiffer at small slip than the plain
  node wheel); sideways 0.26, 0.77, 0.70, 0.76 and 0.95 at 1, 2, 4, 8 and
  12°. Rolling resistance is 2.4% of the load.
- **Clip the pole**: the front-left tyre bursts and the suspension bends;
  hands off, the car pulls at 4.7°/s.
- **The rate**: the taut tread is the stiffest thing in the car, so this
  one blows up already at 1,000 steps a second.

## Limits

- The air has a fixed pressure while the tyre is whole: squeezing the
  tread does not raise it (a real tyre's volume barely changes either).
- The sidewalls are spokes, not membranes, so the tyre's stiffness depends
  less on the pressure than a real one's.

## References

- BeamNG documentation, [wheels](https://documentation.beamng.com/modding/vehicle/sections/wheels/):
  pressure wheels, their pressure (pressurePSI) and their tyre beams.
- Hans B. Pacejka, *Tyre and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012).
