# Direct Sum

Every star pulls on every other, and all the pulls are added up: N²/2
pairs a step. Exact (up to the softening), simple, and the reference the
other algorithms are measured against; but double the stars and each step
takes four times as long.

## The idea

Newton's law of gravity, softened, for star i:

    aᵢ = Σⱼ G mⱼ (xⱼ − xᵢ) / (|xⱼ − xᵢ|² + ε²)^(3/2)

The softening ε (0.1 by default, a tenth of a disk's radius) stands in for
the fact that a simulated star is a cloud of millions of real ones: two of
them passing very close should not fling each other off.

Newton's third law says the pull of j on i is equal and opposite to the
pull of i on j. Computing each pair once and applying it to both stars
halves the work and makes total momentum exact to rounding error, by
construction.

Then **leapfrog** moves the stars: half a step of velocity change (a
"kick"), a full step of motion (a "drift"), new accelerations, the other
half kick. It is symplectic: it exactly conserves a slightly different
energy, so the real energy wobbles but does not drift away, however long
the run.

## How it works

- [`gravity.ts`](gravity.ts): the double loop over pairs i < j, adding each
  pull to both stars.
- [`../shared/nbody.ts`](../shared/nbody.ts): the galaxies (`collidingGalaxies`,
  with the circular speeds from the measured pull, `inwardPull`), leapfrog
  (`leapfrog`), and the energy and momentum the tests check.
- [`../shared/sketch.ts`](../shared/sketch.ts): the loop and the drawing:
  each star adds light to its pixel (the two central masses eight times as
  much), and the sum is tone mapped with 1 − e^(−light), so dense regions
  glow without clipping. Every 600 steps the console reports the energy
  error and the time a step took.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Stars | 200 to 4000: the cost grows as the square |
| Closest approach | Distance between the two centres at their closest: small values merge them, large ones barely disturb them |
| Spins | *One against the orbit* turns the second disk round (retrograde) |
| Disk's share of the mass | The rest is each galaxy's central mass; heavy disks are unstable |
| Softening ε | Smaller: closer encounters between stars are followed, and the disks heat up faster |
| Steps per frame | Time step 0.01; 0 pauses the motion |

## What to look for

- **Exact, and it shows.** Measured over the whole collision (t = 0 to 12,
  2000 stars): the energy error stays within about 0.007%, and momentum
  changes by rounding error only.
- **The cost.** 3.0 ms a step at 2000 stars, 19.4 ms at 5000, 77.9 ms at
  10,000 (Node): each doubling quadruples it. That is why this one stops at
  4000 stars, and why its galaxies look sparse next to the others'.
- **Graininess.** With 1000 stars a galaxy, each star's pull on its
  neighbours is noticeable, and the disks warm up even alone: measured
  over 6 time units, their stars' random radial motion grows from 0.001 of
  the orbital speed to 0.10 (default disk and softening). Try *Heavy,
  unstable disks* for the extreme.

## Limits

- N² work: a few thousand stars on one CPU core at interactive speed.
- One time step for everyone: stars deep in a galaxy's core would deserve
  smaller steps than those in the tails (real codes give each star its
  own).
- A flat sheet of stars with 3D gravity: the disks cannot thicken out of
  the plane (see GPU Direct Sum for 3D).

## References

- Sverre Aarseth, *Gravitational N-Body Simulations: Tools and Algorithms*
  (2003): the direct-summation codes used for star clusters.
- Walter Dehnen and Justin Read, "N-body simulations of gravitational
  dynamics", The European Physical Journal Plus 126 (2011): softening and
  leapfrog.
- Ernst Hairer, Christian Lubich and Gerhard Wanner, "Geometric numerical
  integration illustrated by the Störmer-Verlet method", Acta Numerica 12
  (2003): why leapfrog keeps energy bounded.
