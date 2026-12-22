# Ant Colony Optimisation

What programmers took from ants: a short round trip through many towns, found by
marking good trips and forgetting bad ones.

## The idea

The **travelling salesman's problem**: visit every town once and come home, by the
shortest way. With 60 towns there are more trips than atoms in the universe, and
nobody knows a quick way that is sure to find the best.

Marco Dorigo's idea (1992) was to send ants. A made-up ant starts somewhere and goes
from town to town until she has seen them all, choosing the next by two things: how
**near** it is, and how strongly the way there **smells**. When all are back, the best
trip is marked, and every mark fades a little. Next round, more ants take some of the
ways that were in good trips, and mix them anew.

## How it works

[`aco.ts`](aco.ts) is the **MAX-MIN ant system**:

- the chance of going from `i` to `j` is in proportion to `scentᵅ · (1/distance)ᵝ`;
- only the best ant of a round marks (every fifth round, the best ever);
- no way may smell stronger than a top or weaker than a bottom, or soon every ant
  would walk alike;
- if nothing better has come for 250 rounds, the scent is aired and they start again,
  keeping the best.

`nearest` (always on to the nearest town) and `untangle` (**2-opt**: wherever two legs
cross, turn the stretch between them round) are the plain ways it is compared with.
With *Each untangles its trip first* ants and 2-opt work together, which is how the
method is used in earnest.

## Parameters and controls

| | |
|---|---|
| Towns, Where they lie | |
| Ants a round, Scent fades | More and slower: more thorough |
| Weight of scent, of nearness | Set either to 0 to see what the other does alone |
| Drag a town, click | Moves one, adds one, and starts again |

## What to look for

Length of the best trip:

| Towns | Nearest town | That, untangled | Ants, 400 rounds | Ants that untangle |
|---:|---:|---:|---:|---:|
| 40 | 6.87 | 6.05 | 6.05 | **6.02** (10 rounds) |
| 80 | 10.43 | 9.19 | 8.92 | **8.75** |
| 150 | 13.89 | 12.54 | 12.04 | **11.64** |

- **A haze, then a line.** At first every way smells the same. Bad ones fade, and the
  picture clears from the outside in.
- **Nearness only** never gets better than its luck; **scent only** takes ages to find
  anything worth marking. Together they are quick.
- **Two rings**: watch where they decide to cross from the outer ring to the inner.

## Limits

- It never says how close it is to the best. For towns on a plane other methods
  (Lin-Kernighan, Concorde) are much better; ants earn their keep on problems that
  change, or that nobody has a clever method for.

## References

- Marco Dorigo, Vittorio Maniezzo and Alberto Colorni, "Ant System: Optimization by a
  Colony of Cooperating Agents", IEEE Transactions on Systems, Man, and Cybernetics B
  26 (1996).
- Thomas Stützle and Holger Hoos, "MAX-MIN Ant System", Future Generation Computer
  Systems 16 (2000).
- G. A. Croes, "A Method for Solving Traveling-Salesman Problems", Operations Research
  6 (1958): 2-opt.
