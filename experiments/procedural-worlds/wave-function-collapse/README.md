# Wave Function Collapse

A large picture in the manner of a small one.

## The idea

Cut out every 3 × 3 patch of a small picture, turned and mirrored too. Now make a large picture in
which **every** 3 × 3 patch is one of those. Anything true of the sample on that scale (walls are
one square thick, sand lies between grass and water) is then true of the result.

It is solved like a sudoku. To begin with every place could be any patch.

1. Find the place with the least **doubt**, the one most nearly decided.
2. **Settle** it: pick one of the patches still possible there, the commoner in the sample the
   likelier.
3. **Follow up**: a neighbour that no longer fits any of what is left here is struck out there, and
   what that rules out further on, and so on until nothing changes.

If a place is left with nothing, the picture cannot be finished, and it starts over.

The name is a joke of its author's, Maxim Gumin: a place that could be anything until one looks at it.
There is no quantum mechanics in it.

## How it works

[`wfc.ts`](wfc.ts): `learn` cuts the patches and finds which may lie next to which. `Wave` keeps, for
every place, patch and direction, how many patches next door still support it. When the last of them
goes, so does the patch (`spread`). Doubt is Shannon's entropy, by how common patches are.

Places not yet settled are drawn as the average of what they could still be.

## Parameters and controls

| | |
|---|---|
| Sample | Five to begin with. **Draw on it** with the colours below it |
| Draw on the picture | Asks for a colour there; the rest has to fit |
| Width, Goes on over its edges | |
| Show | Colours, or doubt |

## What to look for

- **It spreads from the first place outwards**, since doubt is least beside what is settled.
- **Few choices, much following up.** In a picture of 2,560 places about 530 are chosen for *Rooms*;
  the others follow.
- **Change one square of the sample** and see how far that goes. One gap in a wall, and there are gaps
  everywhere.
- **Flowers fail often**: six of ten tries get stuck, since stalks have to come down to the ground and
  that is only noticed when they are nearly there. The other samples hardly ever do.

## Limits

- It knows nothing beyond three squares. Roads may lead nowhere and rooms have no door.
- What is asked for may be impossible, and it only finds out by trying.

## References

- Maxim Gumin, *WaveFunctionCollapse* (2016): <https://github.com/mxgmn/WaveFunctionCollapse>.
- Paul Merrell, *Model Synthesis* (PhD thesis, 2009), which had the idea first.
- Isaac Karth and Adam Smith, "WaveFunctionCollapse is Constraint Solving in the Wild", FDG (2017).
