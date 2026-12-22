# FABRIK

Reaching without a single angle: put the hand on the target and drag the arm
after it.

## The idea

Take the hand and simply put it where it should be. The last link is now the
wrong length, so slide its other end along the line until it is right. Do the
same with the next link, and so on to the base, which has now been dragged off
its mount. So put the base back, and drag everything the other way. The hand has
come off the target a little, but less than before. A few rounds and neither
end has to move any more.

The name is Forward And Backward Reaching Inverse Kinematics.

## How it works

[`fabrik.ts`](fabrik.ts): `reachOut` from the target to the base, `comeBack`
from the base to the hand, each a row of "move this point to the right distance
from that one". Angles are only worked out at the end, to draw the arm. Joint
stops are kept on the way back, by turning a link that is bent too far.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Joints | Up to 40 |
| Show the half-way shape | The violet line: on the target, off its mount |
| Joints bend up to | Stops |
| Iterations a second | One round each |

## What to look for

- **Set one round at a time** and watch the violet line's near end come home.
- **Four rounds** for a target that takes the others eight or ten, and the
  least turning of all methods.
- **It pulls, like a rope.** Links near the hand line up with the way they were
  dragged; far joints hardly move. *A rope* shows it with 40.
- **Out of reach** it stretches straight towards the target, exactly.
- **Slow when nearly straight**: targets right at the edge take many rounds.

## Limits

- With tight stops the drag and the stops can argue for ever: with 3 joints
  that bend to 69° it misses 29% of targets where others miss 16% (which cannot
  be reached at all).
- It has no wish for the arm as a whole, only for each link.

## References

- Andreas Aristidou and Joan Lasenby, "FABRIK: A fast, iterative solver for the
  Inverse Kinematics problem", Graphical Models 73 (2011).
