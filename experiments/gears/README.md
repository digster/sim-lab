# Gears

How gears trade speed for torque, drawn true to shape. An engine makes
its best torque in a narrow band of speeds, while a car must crawl away
from rest and cruise at motorway speed; gears are how one serves the
other. This experiment looks inside: a pair of spur gears, a manual
gearbox, and a planetary set.

## The problem

Two meshing gears of z1 and z2 teeth turn at speeds in the ratio z2 : z1,
and, since power (torque times speed) passes through all but about 1% of
it, multiply torque by the same ratio. Three questions follow:

- **Why involute teeth?** For the ratio to be exact at every instant (not
  just on average, which would make the gears rattle and vibrate), the
  teeth must keep pushing along a line through one fixed point. Involute
  flanks do that, and keep doing it if the gears are a little too far
  apart.
- **How does a gearbox choose a ratio?** A manual gearbox keeps every
  pair of gears in mesh all the time and chooses which one drives by
  locking a free-spinning gear to its shaft, which needs both turning at
  the same speed first: the synchroniser's job.
- **How can one gear set give several ratios?** A planetary set has
  three members that can turn; holding one and driving another gives a
  reduction, an overdrive or reverse. Automatic gearboxes stack them,
  and hybrid cars use one to blend an engine and a motor.

## The algorithms

All three use [`shared/involute.ts`](shared/involute.ts): tooth outlines
from involute flanks, internal teeth for a ring gear, and the condition
that lines two gears' teeth up so they mesh.

| Algorithm | What it shows | Measured |
|-----------|---------------|----------|
| [Gear Pair](gear-pair/README.md) | Two spur gears in mesh; the line of action, contact points, tooth force | 17 and 40 teeth: ratio 2.353, contact ratio 1.61; the teeth stay within 0.6 µm of touching at every angle and never overlap |
| [Layshaft Gearbox](layshaft-gearbox/README.md) | A five-speed manual: power path, synchromesh, H-pattern, reverse idler | Ratios 3.59, 2.22, 1.43, 1.00, 0.86, reverse −3.83; synchronising takes 33–210 ms |
| [Planetary Gear Set](planetary/README.md) | Sun, planets, carrier and ring; seven arrangements; the lever analogy | Sun 30, ring 72: 3.40 (ring held), −2.40 (carrier held, reverse), 1.00 (locked) |

## What to look for

- **The line of action.** In the gear pair's inset, the contact points
  only ever move along the red line, and the tooth force always points
  along it.
- **The power path.** In the gearbox, only the lit gears carry torque;
  the rest spin idly at their own speeds, shown above them. Fourth gear
  bypasses the layshaft altogether.
- **Synchronising.** Change gear and watch the input shaft's speed swing
  to the new gear's before the sleeve slides in. Turn synchromesh off and
  try it: the teeth grind until the speeds match.
- **The straight lever.** In the planetary set, whatever the arrangement,
  the three speed arrows' tips lie on one line.

The property tests ([`tests/gears.test.mjs`](tests/gears.test.mjs)) check
that involute teeth touch without overlapping at every angle, that the
contact ratio is the average number of teeth in mesh, the gearbox's
ratios and synchronising, and Willis's equation with torque and power
balance for every planetary arrangement.

## Further reading

- Joseph E. Shigley, Charles R. Mischke and Richard G. Budynas,
  *Mechanical Engineering Design*, McGraw-Hill: the chapters on spur
  gears.
- Faydor L. Litvin and Alfonso Fuentes, *Gear Geometry and Applied
  Theory*, 2nd edition, Cambridge University Press (2004).
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011).
- Howard L. Benford and Maurice B. Leising, "The Lever Analogy: A New Tool
  in Transmission Analysis", SAE 810102 (1981).
