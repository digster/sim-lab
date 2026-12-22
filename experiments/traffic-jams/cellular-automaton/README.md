# Nagel-Schreckenberg

Traffic boiled down to a row of cells and four rules a child could play with
counters.

## The idea

The road is cells of 7.5 m. A cell is empty or holds a car with a speed from
0 to 5 cells a second. Every second, all cars at once:

1. **Speed up** by one, if below the limit.
2. **Slow down** to the number of empty cells ahead.
3. **Dawdle**: with some chance, slow by one for no reason.
4. **Drive** that many cells.

Rule 3 is the one that matters. Without it the cars soon find an arrangement
in which nobody ever brakes. With it, someone dawdles, the next must brake to
rule 2, and if the road is full enough the car after that has to stop.

Stopped cars that are slower to get going than moving ones are to keep going
(the *slow start*) make jams that last. Cars leave the front of a queue only
as fast as they pull away, so a road can carry more even flow than ever
comes out of a jam.

## How it works

[`cells.ts`](cells.ts), whole numbers throughout. In
[`main.ts`](main.ts) `look` runs eighty other roads of 600 cells, a few steps
each frame, to draw the **fundamental diagram**: cars an hour against
crowding, once from even flow and once from a single great queue.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Crowding | Share of cells with a car |
| Speed limit | Cells a second: 5 is 135 km/h |
| Chance to dawdle | Rule 3 for moving cars |
| Chance to dawdle when standing | The slow start |
| Length, Steps a second | |

## What to look for

- **No one dawdles**: the flow is a tent, `min(5ρ, 1 − ρ)`, exactly, and the
  picture is ruled lines.
- **As first published** (0.3 for all): jams come and go all the time, no two
  alike.
- **Two minds.** With hardly any dawdling but slow starts, the two measured
  curves part between about 10 and 17 cars a kilometre: the same road
  carries more or fewer cars depending on whether it has jammed before.
- **A jam eats at the back and is eaten at the front**, one cell at a time, and
  so walks backwards.

## Limits

- Cars stop dead from any speed within a second. The crowd behaves like
  traffic; no single car does.
- One lane.

## References

- Kai Nagel and Michael Schreckenberg, "A cellular automaton model for
  freeway traffic", Journal de Physique I 2 (1992).
- Robert Barlovic et al., "Metastable states in cellular automata for traffic
  flow", European Physical Journal B 5 (1998): the slow start.
