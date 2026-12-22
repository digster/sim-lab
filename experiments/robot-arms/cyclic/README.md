# Cyclic Coordinate Descent

One joint at a time, each turned until the hand points at the target.

## The idea

Hold every joint of an arm but one. What is the best that one can do? The hand
can only move on a circle round it, and the nearest point of the circle to the
target is on the line from the joint to the target. So turn the joint until the
hand is on that line. Then do the same with the next joint, and go round and
round. Every turn brings the hand nearer or leaves it, so the distance can
only fall.

## How it works

`turn` in [`ccd.ts`](ccd.ts): the angle between "joint to hand" and "joint to
target", from their cross and dot products; `sweep` does it for all joints,
from the hand to the base or the other way. No matrices, no divisions, joint
stops by simply stopping.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Rounds start from | *Hand* is how it is usually given; *Base* moves the whole arm first |
| One joint at a time | Shows each turn: the ringed joint, and the line it turned the hand onto |
| A joint turns at most | Small values spread the work over all joints |
| Joints, Joints bend up to | |
| Iterations a second | One round each, or one joint |

## What to look for

- **The curl.** Starting from the hand, the last joints do all they can before
  the big ones move at all. A long arm rolls up like a fern.
- **Base first.** The first joint turns the whole arm to face the target and
  the rest is detail: half the rounds and a third of the turning for 5 joints,
  and for 20 joints two rounds instead of 68.
- **A tentacle**: 24 joints that may turn 12° at a time follow a moving target
  in one smooth curve.
- **A straight line in the chart**: each round takes off about the same *share*
  of the distance.

## Limits

- No say in which of the many answers it finds.
- Several hands on one body need care, since each joint can only please one.
- With tight joint stops it gets stuck: half of all targets for 20 joints that
  bend to 69°, starting from the hand.

## References

- Li-Chun Tommy Wang and Chih Cheng Chen, "A combined optimization method for
  solving the inverse kinematics problem of mechanical manipulators", IEEE
  Transactions on Robotics and Automation 7 (1991).
