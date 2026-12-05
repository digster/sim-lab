# Snowflake Automaton

Snowflakes grown from vapour by Reiter's hexagonal cellular automaton:
three numbers, and the shapes of real snow crystals.

## The idea

Clifford Reiter (2005) reduced snowflake growth to a local rule on a
hexagonal grid. Each cell holds an amount of water `s`; a cell is ice once
`s ≥ 1`. Each step:

1. A cell is **receptive** if it is ice or touches ice.
2. Receptive cells keep their water and gain a little more, `γ` (vapour
   freezing on from the air above and below the plane).
3. The water in the other cells **diffuses**: `u ← u + (α/2)(ū − u)`, with
   `ū` the mean of the six neighbours' free water (receptive neighbours
   count as 0: they absorb whatever reaches them).
4. The grid's edge is held at the background vapour level `β`.

Ice grows where vapour arrives fastest, at the tips, which is the same
instability as in the other algorithms; the hexagonal grid gives six arms.
`β` (humidity) and `γ` choose between dendrites, stars, ferns and broad
sectored arms, much as real air does.

## How it works

- [`snowflake.frag`](snowflake.frag), the buffer pass: a 401×401 hexagonal
  grid stored as rows, odd rows shifted half a cell. Deciding a neighbour's
  free water needs to know whether that neighbour is receptive, so each
  cell reads its neighbours' neighbours too. The pointer plants a speck of
  ice.
- [`image.frag`](image.frag): each pixel finds its hexagonal cell; ice is
  shaded by how much water it has gathered since it froze (older ice has
  gathered more), which brings out ridges and plates as light does inside
  a real crystal.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Background vapour (β) | Humidity: low gives thin dendrites, high gives broad, fast arms |
| Vapour added (γ) | Growth from outside the plane: thickens and smooths |
| Diffusion (α) | How fast vapour spreads |
| Steps per frame | Growth speed |

## What to look for

- **Ferns.** *Fern dendrite* (β 0.4, γ 0.0001): six arms with side
  branches at 60°, like the classic photographs.
- **The presets as a series.** From *Thin star* through *Fern-armed star*
  and *Broad stellar dendrite* to *Broad arms*: more humidity, broader and
  faster growth. (Measured at 8 steps a frame: the broad forms reach the
  grid's edge within a few seconds.)
- **Symmetry is never broken.** The rule and the start are perfectly
  symmetric, so all six arms are identical, which real snowflakes, growing
  in a turbulent cloud, only approximate.

## Limits

- Two dimensions; real crystals also grow in thickness (`γ` stands in).
- Perfect symmetry; no noise, no temperature.
- The grid is small: crystals reach its edge, where the vapour is held
  fixed.

## References

- Clifford A. Reiter, "A local cellular model for snow crystal growth",
  Chaos, Solitons & Fractals 23 (2005).
- Janko Gravner and David Griffeath, "Modeling snow crystal growth: A
  three-dimensional mesoscopic approach", Physical Review E (2009).
- Kenneth G. Libbrecht, "The physics of snow crystals", Reports on Progress
  in Physics (2005).
