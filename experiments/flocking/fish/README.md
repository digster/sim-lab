# Schooling Fish

Three rings round every fish, and three quite different things a school can do.

## The idea

Iain Couzin and colleagues put three zones round each fish:

- **turn away** from anyone in the innermost ring (red);
- **swim alike** with those in the next (yellow);
- **go nearer** to those further out (blue).

Make the yellow ring wider, a little at a time, and leave the rest alone. With none the
fish keep together and that is all: a loose ball that goes nowhere. With one to three
body lengths something odd happens. They start to go round, all the same way, with
nothing in the middle: a **mill**. Barracuda and jack do this. Wider still, and the mill
breaks open and swims off, everyone the same way: a **school**.

Nobody has told them to change. It is like water freezing.

## How it works

[`school.ts`](school.ts): each step every fish looks at every other within its rings, but
not in the blind corner behind it. If anyone is too close, only that counts. Otherwise the
way the yellow ring swims and the way to the blue ring count the same. It turns that way,
no faster than it can, and a little unsteadily.

Two numbers say what the school is doing: how far all swim **one way**, and how far they
go **round** their common middle, both between 0 and 1.

## Parameters and controls

| | |
|---|---|
| Width of the ring they swim alike in | The one to move |
| Width of the ring they go nearer in | |
| Blind behind, Fastest turn, Unsteadiness | |
| Colour | By heading, a mill shows as a colour wheel |
| Press in the water | Frightens them |

## What to look for

150 fish, three runs of each (one way / round):

| Ring's width | |
|---:|---|
| 0 | 0.06 / 0.07, 0.07 / 0.04, 0.08 / 0.04: a ball |
| 1 | 0.11 / 0.59, 0.14 / 0.58, 0.10 / 0.56: a mill |
| 3 | 0.10 / 0.73, 0.09 / 0.71, 0.09 / 0.72: a mill |
| 4 | 0.17 / 0.69, **0.73 / 0.05, 0.70 / 0.05**: either |
| 6 | 0.69 / 0.04, 0.68 / 0.05, 0.70 / 0.07: a school |

- **At 4 it could be either.** Which one depends on what it was before: that is
  **hysteresis**. Widen the ring slowly and a mill may last until 6; narrow it again and the
  school it became lasts until 2.5. The dots in the lower chart go up by one path and come
  down by another. Couzin called it the school's *collective memory*. (One of three schools
  tried went on milling all the way up and back.)
- **Frighten a mill** and it may swim off as a school; frighten a school and it may start
  to mill.

## Limits

- Two dimensions, with fish that turn but never change speed (unless frightened).
- Fish also feel each other through the water, which is left out.

## References

- Iain Couzin, Jens Krause, Richard James, Graeme Ruxton and Nigel Franks, "Collective
  Memory and Spatial Sorting in Animal Groups", Journal of Theoretical Biology 218 (2002).
- Kolbjørn Tunstrøm et al., "Collective States, Multistability and Transitional Behavior in
  Schooling Fish", PLoS Computational Biology 9 (2013): the same in real golden shiners.
