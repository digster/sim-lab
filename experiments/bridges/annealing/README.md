# Shape Annealing

A bridge that designs itself: random changes of shape, kept or refused by a
temperature that slowly falls.

## The idea

Metal cooled slowly settles into a strong, orderly state; quenched, it
freezes in whatever muddle it was in. **Simulated annealing** borrows that.
Make a small random change to the bridge. If it is lighter, keep it. If it
is heavier by `Δ`, keep it anyway with probability `e^(−Δ/T)`. While the
temperature `T` is high the search wanders, over humps and out of dead ends;
as it falls the search gets choosier, and at the end only takes
improvements.

## How it works

In [`annealer.ts`](annealer.ts):

- **The shape** is a strip of triangles between the road and one chord, so
  forces do not depend on how thick members are, and each member can simply
  be given the steel its worst moment needs (buckling included). That makes
  judging a shape quick: one elimination gives the forces for a load on every
  joint of the road (**influence lines**), and any lorry anywhere is a mix of
  those. A fifth of a millisecond a shape.
- **A change** moves a joint, makes a diagonal lean the other way, or adds or
  removes a joint. Moves shrink as it cools.
- **The cost** is the steel in tonnes, plus 20 kg of plates and bolts for
  every joint, without which it would use hundreds of tiny members.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Lorry it must carry | On two axles 3 m apart, anywhere on the bridge |
| Built, Room for it | Above or below the road, and how tall it may be |
| Times stronger than needed | The safety factor |
| Cooling | Slower cooling tries more shapes |
| Seed | Another history |

## What to look for

- **The orange line** goes up as well as down at first. That is the point.
- **It finds the bow.** The chord rises where bending is greatest, in the
  middle, and comes down to the banks, as bowstring trusses built in the
  1840s do. For a 60 t lorry it gets to about 3.9 t of steel and joints,
  against 4.5 t for a Pratt truss and 4.7 t for a Warren truss given exactly
  the steel they need. Different seeds end within 1% of each other.
- **Light loads want more joints.** Struts for a 10 t lorry are slim, so
  shorter ones that buckle later are worth the extra plates.
- **Quenched** (its preset) freezes early, usually a little heavier (3.88 to 3.99 t in four tries).

## Limits

- One chord and one row of triangles: it cannot discover an arch on the banks
  or a cable.
- The lightest bridge is not the cheapest: every member here is a different
  size.

## References

- Scott Kirkpatrick, Daniel Gelatt and Mario Vecchi, "Optimization by
  Simulated Annealing", Science 220 (1983).
- Giridhar Reddy and Jonathan Cagan, "An Improved Shape Annealing Algorithm
  for Truss Topology Generation", Journal of Mechanical Design 117 (1995).
- Anthony Michell, "The Limits of Economy of Material in Frame-structures",
  Philosophical Magazine 8 (1904).
