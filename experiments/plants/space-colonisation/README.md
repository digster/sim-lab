# Space Colonisation

Fill a crown with points, and let twigs grow towards them until all are gone.

## The idea

A crown is a volume of air with light in it, and a tree is a way of reaching all of it with
little wood. So strew points through the volume, and repeat:

1. Every point finds the **nearest** bit of tree, and pulls it.
2. Every bit that is pulled grows one step in the **middle** of its pulls.
3. A point that wood has come close to is **used up**.

Branching is not mentioned. It happens where a twig has points on both sides: once it has
grown towards one lot, the others are nearer to a bit further back, and pull a new twig out of
that. Twigs keep their distance, because the points between them are used up.

The authors first used it for the **veins of leaves**, where the points stand for places that
make auxin, the hormone that veins grow towards.

## How it works

[`colonise.ts`](colonise.ts): `inside` is the crown's outline, `grow` is one round. The nearest
wood is looked up in a grid of cells as wide as a point can be felt.

Then `thickness` runs from the twigs down to the root: `rⁿ` of a branch is the sum of its
twigs' `rⁿ`. With `n = 2` that is **Leonardo's rule**, that the cross-sections add up.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Crown, Height of the trunk | The outline |
| Points | More: denser |
| A point is used up within | The strongest lever. Large: few, gnarled branches; small: a fine lace |
| A point is felt within | Small: twigs wander until they find something |
| Droop | |
| Thickness adds up with power | 2 to 3 in real trees; higher makes thinner trunks |

## What to look for

- **The orange points vanish** in front of the twigs, as if eaten.
- **1,400 points in a round crown** give about 1,700 pieces of wood and 280 twigs, in 59 rounds
  and an eighth of a second.
- **Two crowns** on one trunk: the fork is found, not asked for.
- **Veins of a leaf**: never closed loops, as in a ginkgo. Most leaves do have loops, which
  need another rule.

## Limits

- The outline has to come from somewhere else. See [Reaching for Light](../light/README.md).
- All growing happens at once; a real tree has a history.

## References

- Adam Runions, Brendan Lane and Przemyslaw Prusinkiewicz, "Modeling Trees with a Space
  Colonization Algorithm", Eurographics Workshop on Natural Phenomena (2007).
- Adam Runions et al., "Modeling and visualization of leaf venation patterns", SIGGRAPH (2005).
