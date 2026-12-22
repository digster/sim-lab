# Path Optimisation

The whole movement as one thing: a string of poses from here to there, pulled
short, and pushed off whatever is in the way.

## The idea

Give a movement a cost. A little for every radian turned; a lot for any part of
the arm that comes near an obstacle, more the nearer. Then go downhill, changing
all 28 poses at once.

Done naively it makes kinks: the one pose that is in a ball is pushed, and its
neighbours are not. **CHOMP** (covariant Hamiltonian optimisation for motion
planning) first smooths the push through the string itself, as if the poses were
tied with rubber bands: a push anywhere bends the whole movement gently, and
steps can be long.

Downhill leads to the nearest hollow, and *straight through the ball, held there
by equal pushes from both sides* is one. So there are several ideas at once.
Those that are stuck are dropped, and new ones tried that go by way of a pose
picked at random.

## How it works

[`chomp.ts`](chomp.ts):

- **Fear** (`fear`): zero beyond the margin, then curving up, then straight.
- **The slope** (`judge`): each push on a point of a link turns every joint
  before it by its lever arm. Poses half-way between are looked at as well.
- **The step** (`improve`): the slope is run through the string's stiffness, one
  tridiagonal solve a joint. A step that makes things worse is taken back and
  the next one is shorter.
- **The end** (`follow`) is walked to the target by damped least squares.
- **`Ideas`** keeps six going and picks the cheapest clear one.

## Parameters and controls

| | |
|---|---|
| Joints, Ideas at once | |
| Fear of the balls | Against the liking for short ways |
| Room it would like | The dashed rings |
| Rounds a frame | |
| Drag a ball or the target, scroll on a ball | It thinks again |

## What to look for

- **Rubber bands.** The coloured lines are the hand's way in each idea. New ones
  start as wild corners and pull straight in a few dozen rounds, catching on
  the balls.
- **A single idea** gets stuck again and again; six rarely all do.
- **Too brave**: with little fear a short way through the edge of a ball is
  cheaper than going round.
- **More joints, easier.** Of 30 targets, 23 are solved with four joints and 28
  with six, in fewer rounds: a supple arm has more ways out.

## Limits

- It cannot tell "there is no way" from "I have not found one".
- An early version learned to *leap*: with obstacles checked at the 28 poses
  only, the cheapest movement was one long stride over the ball. Looking
  half-way between as well all but cured it (it still grazes a ball once in 30).

## References

- Nathan Ratliff, Matt Zucker, J. Andrew Bagnell and Siddhartha Srinivasa,
  "CHOMP: Gradient optimization techniques for efficient motion planning", ICRA
  (2009).
- Matt Zucker et al., "CHOMP: Covariant Hamiltonian optimization for motion
  planning", International Journal of Robotics Research 32 (2013).
