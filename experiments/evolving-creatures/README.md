# Evolving Creatures

Joints, bones, muscles and a clock. Nobody tells these creatures how to
walk, jump, swim or climb: thousands are tried, the better ones are copied
with small mistakes, and within a minute something is running across the
screen. Three ways of doing the choosing.

## The problem

Karl Sims showed in 1994 that bodies and behaviour can be evolved together in
a simulated world, and that evolution finds things no designer would. As a
search problem it is awkward in every way: a creature is a mixture of
numbers and structure, its score comes from a simulation with impacts and
friction, there is no gradient to follow, and most random creatures score
nothing at all.

**The creature** ([`shared/body.ts`](shared/body.ts)): 3 to 9 joints, every
one after the first two hung on two others, so links make triangles and the
body keeps its shape. A link is a bone or a muscle. A muscle's length swings
as a sine wave with its own size and phase; one beat drives them all. There
are no senses and no brain.

**The world**: position-based dynamics at 120 steps a second. Muscles have a
strongest pull (250 N) and lose it as they move faster, as real muscle does.
Without that limit evolution found bodies that jump six metres. The ground
grips with friction; water pushes back twenty times harder across a link than
along it, which is what makes a tail work.

**The trials**: how far it walks or swims in 12 seconds; how high its lowest
joint gets in 6; how far up a staircase of growing steps in 12.

## The algorithms

| Algorithm | Keeps | Changes | Body |
|-----------|-------|---------|------|
| [Genetic Algorithm](genetic-algorithm/README.md) | A crowd of 80 | Copies with random mistakes | Evolves |
| [CMA-ES](cma-es/README.md) | One cloud of possibilities | Its centre, size and shape | Given |
| [MAP-Elites](map-elites/README.md) | The best of every kind | Copies with random mistakes | Evolves |

Best score after a number of trials, the middle one of five runs (CMA-ES
with four legs walking and climbing, the hopper jumping, the worm swimming):

| Task | | 500 trials | 1,500 | 3,000 |
|------|---|---|---|---|
| Walk (m) | Genetic Algorithm | 10.0 | 15.6 | 22.8 |
| | CMA-ES | 20.7 | 23.3 | 24.3 |
| | MAP-Elites | 10.9 | 15.6 | 19.0 |
| Jump (m) | Genetic Algorithm | 0.46 | 0.71 | 0.84 |
| | CMA-ES | 0.49 | 0.50 | 0.51 |
| | MAP-Elites | 0.45 | 0.71 | 0.81 |
| Swim (m) | Genetic Algorithm | 3.0 | 4.9 | 5.8 |
| | CMA-ES | 4.1 | 4.5 | 4.9 |
| | MAP-Elites | 2.3 | 3.7 | 4.2 |
| Climb (score) | Genetic Algorithm | 1.3 | 2.8 | 4.0 |
| | CMA-ES | 2.4 | 2.9 | 3.0 |
| | MAP-Elites | 1.2 | 1.9 | 2.5 |

CMA-ES gets there first and then stops: it can only do what its body can.
The other two start behind and pass it by changing the body.

## What to look for

- **The first minute.** Restart (R) and watch: falling over, then dragging,
  then a gait.
- **Fewer joints.** On flat ground evolution throws limbs away. Three or
  four joints are light, and a triangle can gallop.
- **Four worlds, four bodies.** Swimmers grow a hinged tail that lies across
  the way they swim; jumpers are upright springs.
- **Cheats.** Evolution uses whatever the simulator allows. A test here
  checks that a creature with dead muscles neither hops nor creeps, because
  an early version of the friction let it, and evolution had noticed.

## Further reading

- Karl Sims, "Evolving Virtual Creatures", SIGGRAPH (1994):
  <https://www.karlsims.com/evolved-virtual-creatures.html>.
- Joel Lehman et al., "The Surprising Creativity of Digital Evolution",
  Artificial Life 26 (2020): evolution outwitting its simulators.
- Nick Cheney, Robert MacCurdy, Jeff Clune and Hod Lipson, "Unshackling
  Evolution: Evolving Soft Robots with Multiple Materials", GECCO (2013).
- Miles Macklin, Matthias Müller and Nuttapong Chentanez, "XPBD", MIG (2016).
