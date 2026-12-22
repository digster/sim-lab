# Phantom Traffic Jams

Cars go round a circular road with nothing in their way, and still a jam
appears, stands in the road and drifts backwards. Where does it come from?

## The problem

In 2008 Yuki Sugiyama and colleagues put 22 cars on a circle 230 m round and
asked the drivers only to keep going at 30 km/h. Within a few minutes some of
them were standing still. The queue ran *backwards* at about 20 km/h, each
car joining at its tail and leaving at its head, with no crash, no bend and
no bottleneck to blame.

The cause is delay. A driver who closes up on the one ahead brakes a moment
late and so a little harder; the next driver has to brake harder still. If
each passes on more than they got, a touch of the brake becomes a stop some
cars behind. Whether that happens depends on how crowded the road is and how
drivers answer, and each of these models can say exactly when.

## The algorithms

| Algorithm | A car is | Jams come from | Stays even when |
|-----------|----------|----------------|-----------------|
| [Drivers and Cruise Control](drivers/README.md) | A driver who minds the gap and how fast it closes | Gentle, slightly careless driving | The road is emptier, or cars answer harder |
| [Optimal Velocity](optimal-velocity/README.md) | A driver who minds only the gap | Slow answers | Briskness is over twice the slope of the speed curve |
| [Nagel-Schreckenberg](cellular-automaton/README.md) | A cell, moved by four rules | Dawdling at random | Nobody dawdles |
| [Jamitons](jamitons/README.md) | Not there: traffic is a fluid | News travelling too slowly | Pressure rises faster than wanted speed falls |

They are drawn alike ([`shared/road.ts`](shared/road.ts)): the ring, and
beside it the last few minutes with time across and the road upwards, so that
a jam is a band leaning against the paths of the cars.

## What to look for

- **Two motions.** Cars go one way and the jam the other. Follow one line in
  the picture on the right: it climbs, goes flat in the band, climbs again.
- **The jam has a speed of its own.** In the driver model it runs back at
  13 km/h whether there are 18 cars or 26.
- **Brake one car** (press on it) on a road that is *nearly* full enough: the
  ripple dies. Add two cars and it does not.
- **Going slower gets you there sooner.** 22 drivers in a jam average
  8.6 km/h; keeping even they would do 16.

## Further reading

- Yuki Sugiyama et al., "Traffic jams without bottlenecks: experimental
  evidence for the physical mechanism of the formation of a jam", New Journal
  of Physics 10 (2008): <https://doi.org/10.1088/1367-2630/10/3/033001>.
- Martin Treiber and Arne Kesting, *Traffic Flow Dynamics* (2013).
- Raphael Stern et al., "Dissipation of stop-and-go waves via control of
  autonomous vehicles: Field experiments", Transportation Research Part C 89
  (2018).
