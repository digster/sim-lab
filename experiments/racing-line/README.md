# Racing Line

Where on the track to drive. A track is wider than a car, so a driver can
choose the line through each corner: take it wide and the corner's radius
grows, and so does the speed the tyres allow through it. Four ways of
choosing, each judged by the same speed-profile solver.

## The problem

A line is a set of offsets across the track, one at each station along it
(every 3 m here), kept a car's half-width inside the edges. Given a line,
how fast can a car drive it? That is the shared solver
([`shared/profile.ts`](shared/profile.ts)):

1. at each point, the corner's speed limit, where v² κ uses all the grip;
2. forwards round the lap, the most the car can accelerate to by the next
   point, with the grip the corner leaves (a friction ellipse) and the
   engine's power;
3. backwards, the most it can carry and still brake to the next point's
   speed with the grip the corner leaves.

The car: 1400 kg, 150 kW, μ = 1, the air's drag, and downforce if chosen
(grip rising as the square of the speed). The lap time sums each step's
length over its speed. A line is then a point in a box (one offset per
station), and choosing one is an optimisation: of length, of curvature, or
of the lap time itself.

## The algorithms

| Algorithm | Minimises | Hairpin and esses | Oval | Chicanes |
|-----------|-----------|-------------------|------|----------|
| [Centre Line](centreline/README.md) | Nothing: down the middle | 38.75 s, 890 m | 25.72 s, 767 m | 46.05 s, 987 m |
| [Shortest Path](shortest-path/README.md) | The length | 38.26 s, 840 m | 25.33 s, 737 m | 44.70 s, 927 m |
| [Minimum Curvature](minimum-curvature/README.md) | The bend, summed | 34.47 s, 864 m | 24.62 s, 749 m | 40.20 s, 945 m |
| [Minimum Lap Time](minimum-lap-time/README.md) | The lap time | 34.00 s, 858 m | 24.59 s, 748 m | 39.24 s, 938 m |

(12 m wide, no downforce. With a race car's wings every lap is 0.5 to 0.8 s
quicker and the order is the same. The tests check that order, the length
and curvature claims, the grip ellipse and a circle's textbook lap.)

The tracks ([`shared/track.ts`](shared/track.ts)) are closed Catmull-Rom
splines through corner points, which can be dragged in the sketch (the
lines follow); a circle tests the solver.

## What to look for

- **The line's colour** is its speed, blue (slowest) to red (fastest); the
  trace below sets it against the centre line's (grey).
- **The shortest path** hugs the inside of every corner and is the slowest
  of the three non-trivial lines: on the Chicanes 13 km/h at its slowest
  point against 25 for the minimum-curvature line.
- **Minimum curvature** goes out, in to the apex and out again: 4.3 s quicker
  than the centre line on the Hairpin and esses, 5.9 s on the Chicanes.
- **Minimum lap time** starts from minimum curvature and finds another
  0.47 s on the Hairpin and esses and 0.96 s on the Chicanes, mostly by
  straightening the exits of slow corners (the power limit makes exit
  speed worth more than a wider entry); on the Oval, all fast corners,
  0.03 s.
- **Drag a corner point**: the lines are found again (minimum curvature in
  a fraction of a second, then settling; minimum lap time a little each
  frame).

## Further reading

- Alexander Heilmeier, Alexander Wischnewski, Leonhard Hermansdorfer,
  Johannes Betz, Markus Lienkamp and Boris Lohmann, "Minimum curvature
  trajectory planning and control for an autonomous race car", Vehicle
  System Dynamics 58 (2020).
- F. Braghin, F. Cheli, S. Melzi and E. Sabbioni, "Race driver model",
  Computers & Structures 86 (2008).
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), on the racing line and lap-time simulation.
