# Soft-Body Car

A car made of nothing but point masses (nodes) and spring-dampers (beams),
stepped 2,000 times a second: the way BeamNG builds its cars, and Rigs of
Rods before it. Drive it over a kerb, off a ramp, into a wall or a pole;
it bends, breaks and drives on bent.

## The problem

A rigid-body car (Game Car Physics) cannot dent. To dent, the car has to
be made of parts that can move against each other, and the simplest such
parts are nodes joined by beams. Each beam here carries BeamNG's four
numbers: a spring rate, a damping, the force past which it bends for good
(its rest length flows so the force stays at that limit) and the force at
which it breaks ([`shared/nodebeam.ts`](shared/nodebeam.ts)). Some beams
are special kinds: SUPPORT beams only push (bump stops, a tyre's rim) and
HYDRO beams change length on demand (the steering rack).

Everything else follows from stepping it. The difficulty is the step: an
explicit integrator is stable only while the step is short against the
fastest vibration, 2/ω for the stiffest beam on the lightest node, and a
car's beams are stiff and its tyre nodes light. BeamNG's default step is
0.5 ms (2,000 a second), and so is this one.

The car ([`shared/body.ts`](shared/body.ts)) is 4.4 m long and 1,400 kg: a
frame of eleven cross-sections, each a floor pair and a belt-line pair of
nodes, with a roof over the cabin, braced in every face; weaker beams
ahead of the front axle and behind the rear one (the crumple zones). The
proving ground ([`shared/course.ts`](shared/course.ts)) has a 15 cm kerb
stone across the road, a 1.1 m kicker ramp, a concrete wall and a pole.
Nodes collide with all of them (a spring and damper scaled to each node's
mass, Coulomb friction that holds a node still when it can); beams also
meet the pole, which is thin enough to pass between two nodes.

## The algorithms

The same body on three kinds of corner:

| Algorithm | Nodes, beams | The wheels | Into the wall at 54 km/h | After clipping the pole, hands off |
|-----------|--------------|------------|--------------------------|-------------------------------------|
| [Soft Body on Ray Wheels](ray-wheels/README.md) | 52, 242 | a ray, a spring and the Magic Formula per corner | 132 kJ bent, 6 beams broken | runs straight |
| [Beam Suspension and Node Wheels](node-wheels/README.md) | 220, 1,258 | wishbones, uprights, tie rods and coilovers of beams; treads of 32 nodes | 106 kJ bent, 2 broken | pulls left at 10°/s |
| [Pressure Wheels](pressure-wheels/README.md) | 220, 1,258 | the same, with tyres held up by air | 105 kJ bent, 2 broken | front tyre burst, pulls at 4.7°/s |

Each costs 50 (ray wheels) or 150–165 ms of one core per simulated second,
measured in Node: comfortably real time.

## What to look for

- **The default run** (kerb, ramp and wall, 55 km/h): every car takes the
  kerb, flies 0.45 s off the ramp (its middle 1.9 m up) and hits the wall.
  The bonnet shortens; the cabin's floor stays within 3% of its length.
- **The views**: Skin, Beams, and Stress (each beam blue when squeezed, red
  when stretched, against its bending force; yellow once bent for good).
  Slow motion helps with Stress.
- **The physics rate**: at 1,000 steps a second the ray and node cars still
  hold; at 750 they blow up (they create energy, which plastic flow burns
  as fast, so the car melts rather than flies apart); the pressure-wheel
  car's taut treads blow up already at 1,000. At 500 every one does: why
  the rate is so high.
- **Clip the pole**: the front-left wheel hits it. On beam suspension the
  wishbones and tie rod bend, and with the steering let go the car pulls
  to one side for the rest of the drive. The ray car has nothing there to
  bend.
- **The energy account**: kinetic, potential, elastic and the contacts'
  stored energy, plus everything dissipated or bent, less the work of the
  engine, brakes and air: a stable car creates none. Over a whole run with
  its crash the node cars' account drifts by under 2 kJ of about 170 kJ.

## Limits

- Nodes meet the ground, the kerb, the ramp, the wall and the pole; beams
  meet only the pole; nothing meets the car's own panels, so a heavy crash
  can fold panels through each other.
- The frame is coarse (eleven sections): it shows where a car crumples,
  not how a real one's sheet metal folds.
- The car is the lab's own design; nothing of BeamNG's content is copied.
  What is said here about BeamNG is from its documentation.

## Further reading

- BeamNG documentation: [JBeam beams](https://documentation.beamng.com/modding/vehicle/sections/beams/)
  (beamSpring, beamDamp, beamDeform, beamStrength; beam types),
  [wheels](https://documentation.beamng.com/modding/vehicle/sections/wheels/)
  (node wheels and pressure wheels), and
  [BeamNG.tech's physics step](https://documentation.beamng.com/beamng_tech/tools/cosimulationeditor/tight_coupling/)
  (0.5 ms by default, 2000 Hz).
- BeamNG, [Soft-body physics](https://beamng.com/game/about/physics): the
  node-and-beam idea in brief.
- Andrew Witkin and David Baraff, "Physically Based Modeling", SIGGRAPH
  course notes (2001), on mass-spring systems and their step limits.
