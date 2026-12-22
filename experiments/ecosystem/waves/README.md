# Waves of Pursuit

The same equations at every point of a plain, and animals that wander.

## The idea

Take [Rosenzweig and MacArthur's](../equations/README.md) prey and predators and
give each place on a map its own two numbers. Let animals wander off to the
places next door. Now the round of plenty, slaughter, famine and recovery is at
a different stage in different places, and it *travels*: predators move into
places full of prey, and leave bare ground behind them on which prey, later,
recover.

Where a wave is broken, its end curls round after itself. That is a **spiral**,
and it is its own clock: it sends out waves for as long as it lives. The same
mathematics makes spirals of electricity in a failing heart and of colour in
some chemicals.

## How it works

[`step.frag`](step.frag) runs on the graphics card, for a grid of half the pane's
size. Each step adds what flows in from eight neighbours (the diffusion of both)
to what is born, eaten and dies. [`image.frag`](image.frag) shows prey in green
and predators in red, lit from one side.

## Parameters

| Parameter | Effect |
|-----------|--------|
| How fast predators die | Under about 0.95 it goes round, over it settles |
| Prey at which predators eat half as fast | Small: they strip the ground bare |
| Predators roam, against prey | |
| Start | One pack; several; or two slopes crossed, which makes one clean pair of spirals |
| Barren hills | Places with no pasture |

Press to set predators loose.

## What to look for

- **One pack** in an untouched plain: a ring of slaughter runs outwards at a
  steady speed, with a green plain before it and stripes behind.
- **Spirals born of collisions.** Two rings meet and put each other out (neither
  can cross ground the other has emptied). Where they are not quite level, ends
  are left over, and they curl.
- **It never settles**, and no corner stays empty for long.
- **Slow predators** (roam 0.2) make thick, blunt waves; fast ones thin and long.

## Limits

- Animals here wander aimlessly; none of them heads for food or runs away.
- The width of the waves is set by the grid, so a larger pane shows more of them.

## References

- Jonathan Sherratt, Mark Lewis and Alastair Fowler, "Ecological chaos in the
  wake of invasion", Proceedings of the National Academy of Sciences 92 (1995).
- Alexander Medvinsky et al., "Spatiotemporal Complexity of Plankton and Fish
  Dynamics", SIAM Review 44 (2002).
