# Minimum Curvature

The line that bends least, summed round the lap: out, in to the apex, out
again. The classic racing line.

## The idea

A corner's speed limit falls as its curvature rises (v² κ ≤ μ g), so a
line that bends less lets the car carry more speed. With each point on its
station's normal, p_i = c_i + α_i n_i, the bend at a point is near enough
its second difference, p_{i−1} − 2 p_i + p_{i+1} (for points evenly
spaced), and the line minimises

    J(α) = Σ |p_{i−1} − 2 p_i + p_{i+1}|²

with every α_i inside the track: a quadratic in a box. Along any one α_i,
J is a parabola; its lowest point, clamped to the track, is the update
(projected Gauss-Seidel), swept round the lap.

A fourth difference spreads slowly: from a straight start the sweeps took
100,000 to 200,000 rounds. So the problem is solved coarse first, on every
4th station and every 4th of those, each level's line interpolated up as
the next one's start (multilevel); the full-detail sweeps then have only
the short features left. The line appears in a fraction of a second and
settles over the next few.

## How it works

[`../shared/curvature.ts`](../shared/curvature.ts): the three levels, the
sweeps to 0.1 mm and then to 1 µm a few milliseconds at a time;
[`model.ts`](model.ts) makes it.

## Parameters

As the [centre line](../centreline/README.md).

## What to look for

- 34.47 s round the Hairpin and esses, 4.3 s quicker than the centre line;
  40.20 s round the Chicanes, 5.9 s quicker.
- Its J is the least of all four lines (the tests check it). Measured as
  the circle through each three points instead, the minimum-lap-time line
  can bend a little less: the second difference is the curvature only
  where the points are evenly spaced.

## Limits

- It ignores the car: where the engine's power, not the grip, limits the
  speed, a straighter exit beats a wider entry.

## References

- Alexander Heilmeier, Alexander Wischnewski, Leonhard Hermansdorfer,
  Johannes Betz, Markus Lienkamp and Boris Lohmann, "Minimum curvature
  trajectory planning and control for an autonomous race car", Vehicle
  System Dynamics 58 (2020).
