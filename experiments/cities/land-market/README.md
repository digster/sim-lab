# Centres and Land

An even plain of shops and homes, and why it does not stay even.

## The idea

**Shoppers** divide their money over all shops, more to big ones and less to far ones (David
Huff's rule, 1963): in proportion to `sizeᵅ · e^(−cost · distance)`.

**Shops** that take more than they cost to keep grow; the others shrink (Harris and Wilson, 1978).
If `α` is over 1, a shop twice as big draws *more* than twice as much. Then any small lead grows,
and evenness is over. How far a centre can reach before another can live beside it depends on the
cost of the journey.

**People** would like to live where many shops can be reached. So would everybody, and land there
gets dear. They weigh the one against the other, and settle, crowded in the middle and roomy at the
edge. The more people, the better for the shops there.

## How it works

[`market.ts`](market.ts), a plain of 128 × 80 squares, each with some homes and some shop. `step`:

1. how much shop can be reached from each place;
2. what each shop takes, all homes' money being shared out;
3. the price of land, by how much is on it;
4. shops grow or shrink; a tenth as fast, people move.

Every place deals with every other: a hundred million pairs. If distance is measured along streets
(so far east and so far north), the sums come apart into four runs over the plain (`reach`), exactly.

## Parameters and controls

| | |
|---|---|
| How much more than in proportion size draws | `α`: under 1 nothing gathers |
| Cost of travel | How far a centre reaches |
| How land gets dear, How much people mind its price | What keeps people apart |
| A river and a coast | Nothing can be built there |
| Click | Opens a big shop |
| Shift-drag | Moves the dashed line of the section |

## What to look for

After 3,000 steps:

| Size draws | Travel costs | Centres | Largest one's share |
|---:|---:|---:|---:|
| 0.9 | 0.1 | none | |
| 1.05 | 0.1 | 7 | 18% |
| 1.2 | 0.04 | 6 | **44%** |
| 1.2 | 0.1 | 36 | 6% |
| 1.2 | 0.25 | 54 | 3% |
| 1.5 | 0.1 | 1 | 100% |

- **More than a hundred at first**, everywhere; then most go under, and the number settles.
- **Turn the cost of travel down slowly** and watch village shops close.
- **A city forms by itself**: people gather where shops are, so the centres left over are close
  together, with empty country round them.
- **Open a big shop** far out. Often it dies. Sometimes it takes hold and a suburb grows round it.
- **The section**: the price of land is a hill, homes a steeper one, with holes where shops stand.

## Limits

- Everyone has the same money and tastes; there is no work here, only shopping.
- No one remembers: people move for any small gain.

## References

- Britton Harris and Alan Wilson, "Equilibrium values and dynamics of attractiveness terms in
  production-constrained spatial-interaction models", Environment and Planning A 10 (1978).
- David Huff, "A Probabilistic Analysis of Shopping Center Trade Areas", Land Economics 39 (1963).
- William Alonso, *Location and Land Use* (1964): the price of land and distance.
