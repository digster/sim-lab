# Beam Suspension and Node Wheels

Everything is nodes and beams: the body, the suspension and the wheels.
The tyre grips the road only through friction at the nodes that touch it,
and a hard hit bends the suspension for good.

## The idea

Build the corners the way the body is built. A wishbone is two beams from
the body to a ball joint; an upright is a braced cluster of nodes; a
coilover is a spring beam with damping; a steering rack is a beam that
changes length. A wheel is two hub nodes on the axle and a tread of nodes
round them on spokes. Nothing then needs a special rule: the wheel steers
because the tie rod pushes the upright round its kingpin, it rolls because
the tread's nodes stick to the road one after another, and after a crash
the car pulls to one side because a bent tie rod has turned its wheel.

## How it works

The corners are built in [`../shared/corners.ts`](../shared/corners.ts):

- a **subframe** of five body nodes per corner (four wishbone pivots and the
  rack's end), braced to the floor and the belt line;
- an **upright** of five nodes braced together: the lower and upper ball
  joints, the two hub nodes, and a steering arm behind the axle;
- **wishbones**: two beams from each ball joint to its pair of pivots, so the
  upright swings up and down and turns about the line through the joints
  (the kingpin);
- a **tie rod** from the rack to the steering arm, a HYDRO beam at the front
  whose length the steering changes (±10%, about 17° of lock), a fixed toe
  link at the rear;
- a **coilover** from the lower ball joint up to the body: a 32 kN/m spring
  beam with 2,400 N s/m of damping, preloaded to carry its corner's weight,
  and a SUPPORT beam beside it as the bump stop after 9 cm.

The arms bend for good past 35 kN and the tie rods past 20 kN.

The wheel is [`../shared/wheel.ts`](../shared/wheel.ts): 16 tread nodes
round each side (0.45 kg each) at 0.31 m, spokes of 30 kN/m to both hub
nodes, beams round, across and crossed in the tread, and beams to the next
node but one (so a hard landing cannot buckle the ring inwards). Only
radial beams join the tread to the hub, so it turns freely: the hub is its
bearing. The drive and the brakes act as a torque on the tread nodes about
the axle: the drive's reaction on the subframe, the brake's on the upright
(a friction torque between the two, as stiff a damper near rest as the
step allows: a brake that tried to stop the tread each step chattered and
pumped energy into the car).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Run | Kerb, ramp and wall; into the pole; clip the pole with the front-left wheel; or a free drive round a 25 m circle |
| Driven wheels | Rear, front, or all four |
| View | The skin, the beams, or the beams coloured by force |
| Physics rate | 2,000 steps a second, or fewer (and it blows up) |
| Slow motion | How many times slower than real time it plays |

## What to look for

- **One wheel on a tyre rig** (in the tests: the hub carried at 10 m/s under
  3,400 N), against the Magic Formula of [`../shared/tyre.ts`](../shared/tyre.ts):

  | Force as a share of the load | 2% | 5% | 10% | 20% | 50% slip |
  |------------------------------|----|----|-----|-----|----------|
  | Node wheel, driving | 0.36 | 0.86 | 0.95 | 0.99 | 1.00 |
  | Magic Formula | 0.37 | 0.75 | 0.98 | 1.02 | 0.98 |

  | | 1° | 2° | 4° | 8° | 12° |
  |---|----|----|----|----|-----|
  | Node wheel, sideways | 0.24 | 0.42 | 0.70 | 0.69 | 0.48 |
  | Magic Formula | 0.33 | 0.59 | 0.88 | 1.02 | 1.02 |

  Driving, the node wheel is a tyre: stiff at small slip (the stuck nodes'
  spokes stretch, as a brush model's bristles do), then sliding at μ = 1.
  Sideways it peaks lower, near 0.7, and falls off: the tread shifts and
  leans on its spokes before its nodes slide. Rolling resistance is 3.8% of
  the load (a 16-sided tread rolls over its corners), against about 1% for
  a real tyre.
- **Clip the pole**: the front arm of the front-left lower wishbone and the
  tie rod bend by about a third of their length; let go of the wheel and
  the car turns left at 10°/s for the rest of the drive.
- **The wall at 54 km/h**: 106 kJ bent for good, the front's beams yellow in
  the Stress view.
- **Braking** from 40 km/h: 6.4 m, close to μ g.
- **The rate**: stable at 1,000 steps a second; blows up at 750.

## Limits

- 16 nodes round a tread make a polygon: a slight drumming at speed and a
  rolling resistance about four times a real tyre's.
- The steering has no Ackermann geometry, and the suspension is one design
  (double wishbones) at every corner.

## References

- BeamNG documentation, [wheels](https://documentation.beamng.com/modding/vehicle/sections/wheels/)
  (node wheels: hub nodes, tread nodes, numRays) and
  [beams](https://documentation.beamng.com/modding/vehicle/sections/beams/)
  (SUPPORT and HYDRO beams).
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992), on
  suspension geometry.
