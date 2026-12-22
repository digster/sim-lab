# Shape Grammar

A building, worked out from one box by rules.

## The idea

Describe a house front to somebody on the telephone. "Six floors. The ground floor has shops. The others have a
row of windows, one every two metres or so; the second has a balcony all along." You have just used a **split
grammar**: a front is cut into floors, a floor into bays, a bay into wall and window.

Each rule takes a box with a name and gives boxes with other names:

| | becomes |
|---|---|
| a plot | a block, or a block and a wing, or a tower set back in steps |
| a block | four fronts, a core, a roof |
| a front | a ground floor, floors, a cornice |
| a floor | as many bays as go in, and sometimes a balcony |
| a bay | wall round a window |
| a window | glass, frame, bars, sill, shutters |

A box whose name has no rule is built. Cutting has two ways: into parts of given length and shares of the rest
(`split`), and into as many as will go of about some length (`repeat`). That is why the same rules do for a narrow
house and a wide one: there are more windows, not wider ones.

## How it works

[`grammar.ts`](grammar.ts): `RULES` is the whole grammar, and `STYLES` five sets of measures, colours and wishes.
`derive` works it off from a stack. Chance belongs to the place (it is drawn from where a shape stands), so changing
one end of the house leaves the other as it was.

Stopped short (*Stages*), shapes that still have a rule are drawn as plain boxes, which shows the tree of rules one
level at a time.

## Parameters and controls

| | |
|---|---|
| Style, Floors, Width, Depth | |
| Houses in a row | Each its own |
| Stages, Stage by stage | How far the rules are worked out |
| Pull apart | Moves every piece away from the middle |
| G, R | From the plot again; another |

## What to look for

- **Numbers.** A boulevard house 16 m wide and five floors high: 1 plot, 2 blocks, 12 fronts and roofs, 60 floors, 209
  bays, 800 pieces of wall and window, 1,024 of frame and glass. 326 rules applied, in about 10 ms.
- **Change the width slowly.** Bays stretch a little, then there is suddenly one more.
- **Pull it apart**: what looked like walls with holes is panels round windows.
- **Lamps** are lit in one window out of ten or so, and always the same ones.

## Limits

- Only boxes, and roofs. No arches, no round towers.
- Rules do not know of each other. A wing may stand with its windows against the main house, and does.

## References

- Peter Wonka, Michael Wimmer, François Sillion and William Ribarsky, "Instant Architecture", SIGGRAPH (2003).
- Pascal Müller, Peter Wonka, Simon Haegler, Andreas Ulmer and Luc Van Gool, "Procedural Modeling of Buildings",
  SIGGRAPH (2006).
- George Stiny, "Introduction to shape and shape grammars", Environment and Planning B 7 (1980).
