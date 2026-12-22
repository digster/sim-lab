# Eaters and Eaten

Prey across, predators up: one point, going round.

## The idea

Three models, each the last with something added.

**Lotka and Volterra.** Prey breed; predators eat in proportion to how many prey
they meet; predators die. `x′ = x − a x y`, `y′ = a x y − d y`. It goes round for
ever, on whichever circle it started: there is a quantity that never changes,
like energy, and nothing to pull it in or push it out.

**Rosenzweig and MacArthur.** Prey run out of pasture, and a predator that has
just eaten does not eat again at once. Now two things pull against each other.
Crowded prey steady the balance; predators with full stomachs upset it, since
the more prey there are, the *smaller* the share they take. The outcome can be
read off the map: where the red line crosses the yellow curve **right of the top
of its hump**, things settle; left of it, they go round.

**Hastings and Powell.** Something eats the predators. Three kinds, all of them
reasonable, and the result never repeats.

## How it works

[`food.ts`](food.ts): `change` is the models, `step` the classical Runge-Kutta
method, `balance` and `hump` the two numbers that decide. On the map arrows show
which way things go from every place, the yellow curve is where prey hold steady
and the red where predators do.

With three levels there is a **twin** that began a thousandth part away.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Model | |
| Richness of the pasture | How many prey it could hold |
| How greedily predators eat, How soon they are full | |
| How fast they die | Moves the red line |
| Time runs | |

Click on the map, or drag, to start from somewhere else.

## What to look for

- **Start anywhere** in *A richer one*: inside or outside, everything ends on the
  same loop. In *Lotka and Volterra's circles* nothing ever does.
- **The paradox of enrichment.** At a richness of 0.5 it settles; from about 0.71
  it circles; at 2.4 prey fall to a few millionths between feasts. In any real
  pasture that is none. Feeding the prey kills everyone.
- **The teacup.** Three levels trace a cup with a handle. The hunters at the top
  rise and fall slowly; when they are few the other two swing wildly, and how
  many times they swing is never the same twice running.
- **The twin** keeps step for some 900 units of time, and then does not.

## Limits

- Numbers, not animals: there can be a thousandth of a hare, and it can recover.
- Everyone meets everyone. See [Waves of Pursuit](../waves/README.md).

## References

- Michael Rosenzweig, "Paradox of Enrichment: Destabilization of Exploitation
  Ecosystems in Ecological Time", Science 171 (1971).
- Michael Rosenzweig and Robert MacArthur, "Graphical Representation and
  Stability Conditions of Predator-Prey Interactions", American Naturalist 97
  (1963).
- Alan Hastings and Thomas Powell, "Chaos in a Three-Species Food Chain", Ecology
  72 (1991).
