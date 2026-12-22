# Planning in Joint Space

An arm among balls is a dot in a maze. See both at once, and watch two trees
find the way through.

## The idea

Two joints, two numbers: every pose of the arm is a point on a square map, joint
1 across, joint 2 up. Some points are poses that touch a ball. They make a blob
on the map, in the ball's colour. The arm's awkward question, how to swing past
with elbow and hand, is now a plain one: how does the dot get to the other dot
without crossing a blob? (Leave the map on the left and you come back on the
right, since joint 1 goes all the way round.)

With six joints the map has six dimensions and nobody can draw it. But one can
ask of any single pose whether it touches something, and that is enough.
**RRT-Connect** grows two trees of open poses, one from the arm, one from the
target:

1. Pick a pose anywhere at random. The first tree grows one stride towards it
   from its nearest pose, if nothing is in the way.
2. The other tree then runs towards that new pose as far as it can.
3. If it gets there, the way is found. If not, they swap parts.

Random picks land mostly in the open, unexplored parts of the maze, so that is
where the trees grow: *rapidly exploring random trees*.

## How it works

[`rrt.ts`](rrt.ts): `grow`, `step`, and `open`, which feels along a stretch in
steps of 3° and asks `room` whether the arm is clear. The way found is full of
corners. `shorten` picks two places on it and, if the arm can go straight from
one to the other, does.

The goal is not one pose: `poses` finds up to five that have the hand on the
target, and the second tree starts from all of them.

## Parameters and controls

| | |
|---|---|
| Joints | 2 shows the whole maze; with more, a slice of it at the other joints' present angles |
| Longest step of a tree | Short ones creep, long ones hit things |
| Random poses a frame | |
| Drag a ball or the target, scroll on a ball | The maze changes shape |

## What to look for

- **Drag a ball** and see its blob bend and swell. Near the base a small ball is
  a wall from top to bottom: it stops the first link, whatever the elbow does.
- **Two green dots**: elbow left and elbow right. The nearer one on the left may
  be the far one on the map.
- **Three joints**: the slice changes as the arm moves, and the yellow way seems
  to cross blobs. It passes them in the direction that is not drawn.
- **Quick.** With four joints a way takes about 260 poses in the trees and a
  hundredth of a second.

## Limits

- Given time it finds a way if there is one, but it can never say that there is
  none; it gives up at 6,000 poses.
- The way is only short, not shortest (RRT* mends that, at a price).

## References

- James Kuffner and Steven LaValle, "RRT-Connect: An Efficient Approach to
  Single-Query Path Planning", ICRA (2000).
- Tomás Lozano-Pérez, "Spatial Planning: A Configuration Space Approach", IEEE
  Transactions on Computers C-32 (1983).
