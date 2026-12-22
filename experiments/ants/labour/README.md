# Division of Labour

Three jobs, a nest full of ants, and nobody in charge.

## The idea

Think of a shared kitchen. The washing-up grows; the tidiest person minds first and
does it, so it never gets to where the others would mind. The others seem never to
do any. Let the tidy one go away, and after some days somebody else does.

Ants work like that, as far as one can tell. Each job left undone cries louder:
brood grow hungry, rubbish piles up, stores run down. Each ant has a **threshold**
for each cry `s`: she takes the job up with a chance of `s² / (s² + θ²)`. The one
with the lowest `θ` goes first, and her work quiets the cry for the rest.

Add one thing, that **doing a job makes an ant mind it sooner**, and not doing it
later, and ants who were born alike drift apart into nurses, cleaners and foragers.

## How it works

[`nest.ts`](nest.ts), four steps a second. A cry rises steadily and falls with every
ant at work on it. Working ants leave off with a small chance; idle ones meet the
three cries in a random order. *Set in their ways* is 0 if each does everything
alike, 100% if each does one thing only.

The strips at the bottom right are all the thresholds, an ant to a column: bright
means she minds soon.

## Parameters and controls

| | |
|---|---|
| How unlike they are born | Spread of the first thresholds |
| How much doing a job teaches | 0: they stay as they were born |
| The brood's, stores' needs, the rubbish | How fast each cry rises |
| Chance of leaving off | |
| Click a chamber | Takes away the ants who mostly work there |
| B | Brings them back |

## What to look for

With 120 ants, after an hour:

| Born | Learning | Set in their ways |
|---|---|---:|
| Alike | no | 10% |
| Alike | yes | 57% |
| Somewhat unlike | no | 28% |
| Somewhat unlike | yes | 72% |
| Very unlike | no | 57% |

- **The right number, always.** About 18 nurses, 12 cleaners and 24 foragers, in
  every row of the table. Nobody counts them.
- **Take the foragers away**: with learning, 52 go, the cry rises to half of its
  scale, others mind, and within a quarter of an hour 26 are at it again.
- **Take them away from a colony all alike that learns nothing** and there are too
  few left altogether: everyone who had ever foraged most is gone.
- **Raise the brood's needs**: foragers and cleaners turn nurse, and the strips move.

## Limits

- Age, which in real ants decides much (the young nurse, the old forage), is left out.
- Finding the job takes no time.

## References

- Eric Bonabeau, Guy Theraulaz and Jean-Louis Deneubourg, "Quantitative study of the
  fixed threshold model for the regulation of division of labour in insect
  societies", Proceedings of the Royal Society B 263 (1996).
- Guy Theraulaz, Eric Bonabeau and Jean-Louis Deneubourg, "Response threshold
  reinforcement and division of labour in insect societies", Proceedings of the
  Royal Society B 265 (1998).
