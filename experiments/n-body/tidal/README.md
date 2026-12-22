# Torn by a Black Hole

A few times in ten thousand years, in the middle of any galaxy, a star comes too near.

## The idea

A star is a ball of gas that its own weight holds together. Send it past something very heavy. The hole pulls on the near side harder than on the far side. Subtract what pulls the whole star along, and what remains stretches it: a **tide**. The moon does it to the sea.

The tide grows with the cube of nearness, and the star's hold on itself does not. So there is a distance at which the star loses, the **tidal radius**: the cube root of the hole's mass, in radii of the star. The dashed ring.

Then the gas is on its own. That which was on the near side is deeper in the hole's pull and too slow to get away; the far side has the more speed, and leaves. Half and half. What comes back does so in order of energy, first the most tightly bound, then less and less, as time to the power of −5/3. That is how astronomers know what they see when a quiet galaxy
flares up and fades in just that manner.

## How it works

[`star.ts`](star.ts):

- The star is a thousand **blobs of gas** that overlap ([smoothed particles](../../fluid-simulation/sph/README.md)). How crowded they are gives the pressure.
- `pull` goes through all pairs once for gravity, and notes who is near whom; then through the near ones for pressure and friction.
- It begins with mass spread as theory has it for such a star (Lane and Emden), and is left alone for a while, so that it finds its balance.
- `send` puts it on a parabola, the path of something that fell from very far away.
- `core` asks which blobs still hold each other: too slow to leave the mass they surround.

Units: the star's mass, its radius, and G are 1. A star like the sun takes about half an hour for one unit of time.

## Parameters

| Parameter | Effect |
|-----------|--------|
| How deep it dives | The tidal radius divided by how near it comes |
| The hole's mass | From 30 stars to a million |
| Blobs of gas | |
| Keep in view | |
| Colours | White: still a star. Orange: will come back. Blue: leaves for ever. Or density |

## What to look for

| How deep | Still a star | Comes back | Leaves |
|---|---:|---:|---:|
| 0.5 | 100% | 0% | 0% |
| 0.6 | 96% | 3% | 1% |
| 0.7 | 77% | 14% | 10% |
| 0.8 | 43% | 32% | 25% |
| 0.9 | 0% | 45% | 55% |
| 1.0 | 0% | 50% | 50% |

- **It is all over at 0.9.** Careful simulations with a hundred times as many blobs say the same for this kind of star (Guillochon and Ramirez-Ruiz, 2013).
- **A graze** (0.6): the star rings like a bell, spins, and loses its outermost gas in two arms. Watch it with *Keep in view: the star*.
- **The energies** spread evenly over a range that theory gives as the hole's mass over the tidal radius squared: ±10 here. Measured, ±9.
- **Falling back**: the dots, from these blobs, against the straight line of the −5/3.
- **A deep dive** (2.5): the star is squeezed flat like a pancake as it passes. But it hardly flies apart any faster. The energies were settled at the tidal radius.

## Limits

- Newton's gravity. Near a true black hole paths turn, and the stream runs into itself.
- Gas does not heat up by friction here, nor shine.
- A thousand blobs have a coarse skin: 99% of the star lies within 0.8 of its radius, instead of 0.9.

## References

- Martin Rees, "Tidal disruption of stars by black holes of 10⁶–10⁸ solar masses in nearby galaxies", Nature 333 (1988).
- James Guillochon and Enrico Ramirez-Ruiz, "Hydrodynamical Simulations to Determine the Feeding Rate of Black Holes by the Tidal Disruption of Stars", The Astrophysical Journal 767 (2013).
- Daniel Price, "Smoothed particle hydrodynamics and magnetohydrodynamics", Journal of Computational Physics 231 (2012).
- Shuying Gezari, "Tidal Disruption Events", Annual Review of Astronomy and Astrophysics 59 (2021): what is seen.
