# CMA-ES

Keep a cloud of possibilities, and let what works decide where it moves and
what shape it takes. The body is given; only its movement evolves.

## The idea

When what is searched for is a list of numbers, a crowd is wasteful. The
**covariance matrix adaptation evolution strategy** keeps only a description
of one: a normal distribution with a centre, a size and a shape. Draw a
dozen points from it, try them, and move the centre towards the best half.
Then the clever part: remember which *direction* those lay in, and stretch
the cloud that way. If walking needs the left knee and right hip to change
together, the cloud learns it, and the next tries change them together.

## How it works

[`evolver.ts`](evolver.ts), class `CMA`, with Hansen's standard constants:

1. **Ask**: `x = m + σ B D z`, with `z` normal and `C = B D² Bᵀ` the cloud's
   shape (its axes found by Jacobi rotations).
2. **Tell**: order the points by score; the new `m` is a weighted average of
   the best half.
3. **Shape**: `C` moves a little towards the spread of those steps, and
   towards the path the centre has been taking.
4. **Size**: compare how far the centre has travelled lately with how far a
   random walk would. Further: steps agree, so `σ` grows. Less: they cancel,
   so it shrinks.

A creature is `2 × muscles + 1` numbers: each muscle's swing and phase, and
the beat. Tests run the search on an ellipsoid stretched a thousandfold and
on Rosenbrock's curved valley; it solves both to 10⁻⁸.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Task | Walk, jump, swim or climb |
| Body | Two legs, four legs, a worm, a hopper |
| Tries in a generation | 0 uses the rule 4 + 3 ln n (11 for four legs) |
| Size of the cloud at first | Too small and it only polishes where it starts |
| Seed, Time spent evolving | As in [Genetic Algorithm](../genetic-algorithm/README.md) |

## What to look for

- **The shape** (left picture): red squares are numbers that have learnt to
  change together, blue ones in opposite directions.
- **The size σ** falls as it settles. When it stops falling and grows, the
  cloud has found a slope and is running down it.
- **Best and middle meet.** At the end every try is nearly the same creature;
  in the genetic algorithm that never happens.
- **Fast, then finished.** 20 m in 500 trials, and hardly better after 3,000.
  Another seed often ends in another gait.

## Limits

- It finds one answer, near where it starts; restarts with bigger crowds are
  the usual cure.
- Numbers only: it cannot add a leg.
- The matrix has n² entries, so beyond a few hundred numbers it gets slow.

## References

- Nikolaus Hansen and Andreas Ostermeier, "Completely Derandomized
  Self-Adaptation in Evolution Strategies", Evolutionary Computation 9
  (2001).
- Nikolaus Hansen, "The CMA Evolution Strategy: A Tutorial" (2016):
  <https://arxiv.org/abs/1604.00772>.
