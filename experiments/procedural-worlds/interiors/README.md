# Furnished Flat

A flat one could live in: a plan that keeps some rules, and furniture that is not in the way.

## The idea

**The plan.** Give each room an area, put the rooms in some order, and cut the outline up so that each
has its area and none is too thin (a *squarified treemap*, made for showing what fills a disk). Then ask:
has every room daylight? Does the hall open on nearly all? Must anyone go through a bedroom? Mostly the
answer is no, so take another order and try again. It costs next to nothing.

**The furniture.** A bed can stand in some two hundred ways in a bedroom, and so can the wardrobe and the
chest: millions together, few of them any good. This is a **constraint problem**. Each piece has its list of
places; two pieces may not overlap, nor stand in the room the other needs in front. So

1. take the piece with the **fewest** places left,
2. put it in one of them, and strike out all that rules out for the others,
3. if a piece has none left, **step back** and take another place for the last one.

## How it works

[`flat.ts`](flat.ts):

- `squarify` cuts, `design` tries orders, `fit` sets doors and windows, or says no.
- `places` lists where a piece could stand by itself: back to a wall, clear of doors, low before windows.
- `agree` says whether two may stand so. Some belong together: the bedside table beside the bed, the
  cooker beside the worktop, the television opposite the sofa.
- `Solver` is the search, one step at a time for every room at once. If a room simply cannot hold all its
  furniture, the last piece on its list is left out.

## Parameters and controls

| | |
|---|---|
| Bedrooms, A study | |
| Show the places still open | Those of the piece whose turn is next, faintly |
| Show the room each needs | The stretch in front that has to stay clear |
| Click a room | Furnishes it afresh |

## What to look for

Twenty flats of each size:

| Flat | Plans tried for one | Steps for a room | Time for all |
|---|---:|---:|---:|
| One bedroom | 15 | 14 | 3 ms |
| Two bedrooms | 65 | 10 | 1 ms |
| Two and a study | 136 | 8 | 1 ms |
| Three and a study | 702 | 11 | 5 ms |

- **More rooms, far more tries.** Every room more is one more that has to touch the hall.
- **The sofa goes early.** The television must face it, which leaves few places for either.
- **Steps back** come mostly in the kitchen, the tightest room, and there one flat in ten has no room for a
  fridge.

## Limits

- Everything is a rectangle, square to the walls, and good enough is good enough: no arrangement is preferred
  to another as long as it keeps the rules.
- Whether one can walk from the door to every piece is not checked; the clear stretches make it likely.

## References

- Mark Bruls, Kees Huizing and Jarke van Wijk, "Squarified Treemaps", Joint Eurographics and IEEE TCVG
  Symposium on Visualization (2000).
- Fernando Marson and Soraia Raupp Musse, "Automatic Real-Time Generation of Floor Plans Based on Squarified
  Treemaps Algorithm", International Journal of Computer Games Technology (2010).
- Paul Merrell et al., "Interactive Furniture Layout Using Interior Design Guidelines", SIGGRAPH (2011): with
  preferences instead of rules.
