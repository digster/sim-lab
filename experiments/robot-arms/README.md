# Robot Arms

Where should each joint be for the hand to be *there*? And how should it get
there without hitting anything?

## The problem

Going from joint angles to the hand is easy: add the links up. Going back is
**inverse kinematics**, and it is awkward in three ways. The equations are full
of sines, so there is seldom a formula. With more joints than needed there are
endlessly many answers, and an arm would like a graceful one. And at some
poses, an arm stretched out for one, the hand cannot move a certain way at all,
however the joints turn.

Getting there is harder still. An arm among obstacles has to be thought of
whole, elbow and all. Seen from the joints, a ball in the room is a strangely
shaped wall in a space with as many dimensions as there are joints, and the
question becomes how to get through a maze.

## The algorithms

| Algorithm | Finds | Idea |
|-----------|-------|------|
| [Cyclic Coordinate Descent](cyclic/README.md) | A pose | Turn one joint at a time to point the hand at the target |
| [Jacobian Methods](jacobian/README.md) | A pose | How the hand moves for small turns, used backwards |
| [FABRIK](fabrik/README.md) | A pose | No angles: drag the points about |
| [Path Optimisation](optimisation/README.md) | A movement | A string of poses, pulled short and pushed off obstacles |
| [Planning in Joint Space](planning/README.md) | A movement | Two trees feel their way through the maze until they meet |
| [Six-Axis Arm](six-axis/README.md) | A pose, in 3D, sixty times a second | Damped least squares on place and direction |

The first three share a bench ([`shared/bench.ts`](shared/bench.ts)), so that
the same target can be tried with each.

## What to look for

The same 400 targets, an arm of so many joints starting from rest, to within a
millimetre (middling number of iterations, share of targets not reached in 500,
and how far all the joints turned):

| Method | 5 joints | 20 joints | 20 joints that bend to 69° |
|---|---:|---:|---:|
| Cyclic, hand first | 10, 0%, 707° | 68, 3%, 3,267° | 27, **48%**, 2,691° |
| Cyclic, base first | 5, 0%, 239° | **2**, 0%, 740° | 5, 0%, 450° |
| Jacobian transpose | 33, 0%, 273° | 36, 15%, 333° | 38, 10%, 375° |
| Pseudoinverse | 8, 0%, 351° | 8, 0%, 506° | 7, 13%, 2,212° |
| Damped least squares | 9, 0%, 337° | 8, 0%, 492° | 8, 12%, 897° |
| FABRIK | **4**, 0%, **185°** | 7, 0%, **193°** | 9, 2%, **213°** |

- **FABRIK is both quick and lazy**: the joints turn least, so shapes stay
  natural. It is less at home with joint stops (with only three joints it
  fails where others do not).
- **Hand first or base first** makes all the difference to cyclic descent.
- **Knowing it is possible is not the same as finding it.** Among the balls,
  with four joints, path optimisation finds a clear movement for 23 of 30
  targets and planning for all 30, in a fortieth of the time. But optimised
  movements are smoother, and 11% shorter.

## Further reading

- Kevin Lynch and Frank Park, *Modern Robotics* (2017):
  <http://modernrobotics.org>.
- Samuel Buss, "Introduction to Inverse Kinematics with Jacobian Transpose,
  Pseudoinverse and Damped Least Squares Methods" (2004).
- Steven LaValle, *Planning Algorithms* (2006): <http://lavalle.pl/planning/>.
