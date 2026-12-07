# Shortest Path

The line of least length that stays on the track: a string pulled taut
between the edges.

## The idea

Each point of the line lies on its station's normal, across the track.
For fixed neighbours, the shortest way from the one behind to the one ahead
through that normal is where the straight between them crosses it. Moving
each point there in turn (and back inside the edges if it falls outside),
and sweeping round the lap until nothing moves, pulls the line taut: it
runs straight wherever it can and touches the inside edge of every bend.

The length is a convex function of the offsets (a sum of distances), and
each move solves it exactly along one offset, so the sweeps converge to
the shortest path.

## How it works

[`model.ts`](model.ts): the crossing of the neighbours' straight with each
normal, clamped to the track; sweeps until no offset moves by 0.1 µm (a
few hundred).

## Parameters

As the [centre line](../centreline/README.md).

## What to look for

- 840 m round the Hairpin and esses against the centre line's 890, but only
  0.5 s quicker (38.26 s): it takes every bend on its tightest radius.
- On the **Chicanes** it is 60 m shorter than the centre line, and its
  slowest point is 13 km/h, against the minimum-curvature line's 25.

## Limits

- Short is not fast: a car cannot take the inside edge at speed.

## References

- Joseph S. B. Mitchell, "Shortest Paths and Networks", in *Handbook of
  Discrete and Computational Geometry*, CRC Press (2004), on shortest paths
  in corridors.
