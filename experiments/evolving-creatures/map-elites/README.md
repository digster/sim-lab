# MAP-Elites

Not one winner but a map of them: the best creature of every kind.

## The idea

Ordinary evolution asks "which is best?" and gets one answer, often the
first good design that turned up. **MAP-Elites** (Mouret and Clune, 2015) asks
"how good can each *kind* be?" It lays out a grid whose axes describe what a
creature is like, not how well it does, and keeps the best one found in each
box. A clumsy tall thing is safe as long as no other creature that tall does
better. That gives odd designs time, and they turn out to be stepping
stones: good creatures in one box often descend from middling ones in
another.

## How it works

In [`evolver.ts`](evolver.ts):

1. Begin with a few hundred random creatures.
2. Pick a random filled box and make a child of its keeper.
3. Try it, and see **what it is like**: how tall it stands for its length
   (across), and how much of the time any part of it is on the ground, or in
   water how fast it beats (up).
4. If that box is empty, or its keeper scores less, the child moves in.

There are no generations; the chart counts batches of a hundred trials.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Task | Walk, jump, swim or climb |
| Random creatures to begin with | More fills more boxes at once |
| Size of the mistakes, Seed, Time spent evolving | As in [Genetic Algorithm](../genetic-algorithm/README.md) |

## What to look for

- **Click the map.** Bright boxes are good. Try the tall end, the long end,
  the hoppers at the bottom, and see how differently they get there.
- **Where the best live**: walkers that spend the least time on the ground
  are the fastest.
- **Empty boxes** are often impossible ones: nothing jumps without leaving
  the ground.
- **The average box** keeps rising after the best has stopped: the map is
  still improving.

## Limits

- For one goal alone it is slower than the genetic algorithm: 19 m against
  23 after 3,000 trials.
- Someone has to choose the axes, and that choice decides what "different"
  means.

## References

- Jean-Baptiste Mouret and Jeff Clune, "Illuminating search spaces by mapping
  elites" (2015): <https://arxiv.org/abs/1504.04909>.
- Justin Pugh, Lisa Soros and Kenneth Stanley, "Quality Diversity: A New
  Frontier for Evolutionary Computation", Frontiers in Robotics and AI 3
  (2016).
- Antoine Cully, Jeff Clune, Danesh Tarapore and Jean-Baptiste Mouret,
  "Robots that can adapt like animals", Nature 521 (2015).
