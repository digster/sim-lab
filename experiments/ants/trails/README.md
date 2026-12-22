# Foraging Trails

Thousands of ants that smell only what is just in front of them, and roads that
nobody planned.

## The idea

An ant leaves the nest and wanders. As she goes she lays a scent that says *this
way home*, strong at first and weaker the longer she has been out. If she comes
across food she takes a crumb, turns round, and follows that scent back; and now
she lays another, *this way to food*, again strongest where she set out. Ants
without a crumb that cross it turn into it, find the food, and strengthen it.

Since each scent grows stronger towards what it leads to, following it uphill is
all an ant needs to do. And since a shorter way has less time to wear thin, it
smells better.

Desert ants cannot use scent: it dries at once. They keep count of every step and
turn, and so know at any moment how far and which way home is (*path integration*).
Choose *Counting steps* to give these ants that gift.

## How it works

[`colony.ts`](colony.ts), one `step` a tick:

- **Three sniffs**, left, ahead and right. She turns one way with a chance that
  grows with the scent there, raised to a power (*How strictly they follow it*).
- **Walls** are felt along: the first open way near where she was going.
- **Marking**: a square keeps the strongest mark it has been given, so a crowd
  does not drown the slope.
- **Air**: both scents fade everywhere and spread a little, though not through
  walls.
- An ant who has been out so long that she has nothing left to mark with is lost,
  and another sets out.

## Parameters and controls

| | |
|---|---|
| Ground | Open field, a wall with two gaps, a maze |
| They find home by | Scent, or counting steps |
| Scent fades, spreads | |
| An ant's scent lasts | How far from home she can still mark |
| How strictly they follow it, wander | Order against exploring |
| Brush | Draw walls, food, clearings, or wipe scent away |

## What to look for

1,500 ants, 8,000 ticks; crumbs brought home in the last 2,000:

| Ground | By scent | By counting steps |
|---|---:|---:|
| Two gaps in a wall | 4,663 | 6,952 |
| Maze | 1,080 | 4,463 |

- **The first thousand ticks bring nothing.** Then one ant finds food, a dozen
  follow, and within a few hundred ticks there is a road.
- **Roads get straighter.** Watch *Ticks on the way back* fall.
- **Draw a wall across a road.** Ants pile up, spread along it, and a new road
  forms round one end.
- **Slow fading is worse, not better**: at 0.2% a tick, old and wrong marks
  linger, the way back takes three times as long and a quarter as much is brought.
- **Hardly listening** (strictness 1): 2,763 ants are lost and there is no road.
- **Ant mills.** Now and then a ring of ants follows its own scent round and round.
  Real army ants do this too, sometimes until they die.

## Limits

- Real ants lay scent from a gland that runs dry, in drops; here it is as even as
  paint.
- Few kinds of ant have been shown to use a separate "way home" scent.

## References

- Ralph Beckers, Jean-Louis Deneubourg and Simon Goss, "Trails and U-turns in the
  Selection of a Path by the Ant *Lasius niger*", Journal of Theoretical Biology
  159 (1992).
- Martin Müller and Rüdiger Wehner, "Path integration in desert ants, *Cataglyphis
  fortis*", Proceedings of the National Academy of Sciences 85 (1988).
- Liviu Panait and Sean Luke, "A Pheromone-Based Utility Model for Collaborative
  Foraging", AAMAS (2004): two scents.
