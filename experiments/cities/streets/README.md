# Street Networks

Houses choose their places one at a time, and streets grow out to meet them.

## The idea

A new house has to be joined to the streets there are. The cheapest is a short lane from the
nearest point. But a house between two streets has *two* nearest points, one on each side, and if
both grow towards it, they meet there and a **block** closes. That single rule gives a net like
that of an old town: lanes at odd angles, blocks of all sizes, few dead straight lines.

And where does the next house go? Where it is easy to get to, but not too crowded. The measure of
"easy to get to" is **betweenness**: how many of all the shortest ways from anywhere to anywhere
pass by. Streets with much of it attract houses; houses bring lanes; lanes send more ways through
those streets.

## How it works

[`network.ts`](network.ts):

- `settle` looks at forty places near the town and picks one, likelier the better it is.
- `build`: every house not yet joined finds the street points it can *see*, those with no other
  street point nearer both to it and to the house, and pulls each a step its way. A point pulled by
  several goes in the middle of its pulls.
- `traffic` is Ulrik Brandes' method for betweenness, from thirty points taken at random.

## Parameters and controls

| | |
|---|---|
| Houses, Houses a second | |
| How much they want to be where many pass | Against how much they mind being close together |
| How choosy they are | 0: they settle anywhere |
| Steps of street for each house | How quickly streets follow |
| Colour | Traffic, or the price of land |
| Click | Builds a house where you like |

## What to look for

600 houses:

| | Closed blocks | Length of street | Spread |
|---|---:|---:|---:|
| Room to breathe | 51 to 56 | 2,410 | 39 |
| An old town | 138 to 144 | 2,370 | 33 |
| Everyone to the main street | **194 to 206** | 2,430 | 30 |

- **A main street appears** and keeps moving as the town grows round it.
- **The more people crowd to busy streets, the more blocks close**: houses land between streets and
  not beyond them.
- **Four units of street for each house**, from the hundredth house to the last. Where a town cannot
  spread, and only fills in, street would grow more slowly than houses, as their square root.

## Limits

- Streets never widen, move or disappear, and nobody has a plan or a horse and cart to turn.
- Houses are points; a block may be too small to hold any.

## References

- Marc Barthélemy and Alessandro Flammini, "Modeling Urban Street Patterns", Physical Review Letters
  100 (2008).
- Marc Barthélemy and Alessandro Flammini, "Co-evolution of density and topology in a simple model of
  city formation", Networks and Spatial Economics 9 (2009).
- Ulrik Brandes, "A faster algorithm for betweenness centrality", Journal of Mathematical Sociology 25
  (2001).
