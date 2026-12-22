# Integrators

Six ways of taking a step, and what becomes of small mistakes.

## The idea

You know where a planet is, how fast it goes, and how it is pulled *here*. A moment later all three are different. A computer has to pretend that they stay the same for a little while: a **step**. So every step is a little wrong. How wrong is one question. The other is what happens
when you take a million.

| Method | A step is | Looks at the pull |
|---|---|---:|
| Euler | Move by the speed, speed up by the pull | 1 |
| Euler, swapped | Speed up first, then move by the *new* speed | 1 |
| Leapfrog | Half a move, a whole push, half a move | 1 |
| Runge-Kutta 4 | Four looks ahead, averaged | 4 |
| Yoshida 4 | Three leaps, the middle one *backwards*, so that errors cancel | 3 |
| Leapfrog, varied | Leapfrog with short steps where the pull is strong | 1 (and 1 to choose the step) |

Looking at the pull is what costs time, with many bodies. So all are given the same number of looks, not of steps: Runge-Kutta takes a quarter as many steps as leapfrog.

## Why leapfrog is loved

It is not very exact. But play it backwards, and it goes back the way it came; and it neither spreads nor squeezes the room of all possible states. Such a method (called *symplectic*) follows, not the true laws, but **some laws exactly**, very near the true ones. Those have an energy of their
own, and keep it. So its error in the true energy swings to and fro, and never grows.

Runge-Kutta follows no laws. It is closer at each step, and each step loses a little. That adds up.

## How it works

[`methods.ts`](methods.ts) has the six, each about ten lines, and three things to move. `truth` is where the planet really is (Kepler's equation). [`main.ts`](main.ts) draws both curves on scales of powers of ten, on which "grows in step with time" is a straight line that climbs.

## Parameters

| Parameter | Effect |
|-----------|--------|
| What moves | A planet on an ellipse; three bodies chasing each other along an eight; three bodies let go at rest |
| How far from a circle | Long ellipses rush past the sun, and need short steps there |
| Looks at the pull, each time round | |
| Faster and faster | Since errors take a hundredfold to show, time speeds up |

## What to look for

The ellipse (0.5 from a circle), 400 looks each time round. Energy off by:

| After so many times round | 1 | 10 | 100 | 1,000 |
|---|---:|---:|---:|---:|
| Euler | 34% | 69% | 96% | flown away |
| Euler, swapped | 2.2% | 2.2% | 2.2% | 2.2% |
| Leapfrog | 0.018% | 0.018% | 0.018% | 0.018% |
| Runge-Kutta 4 | 0.003% | 0.03% | 0.3% | 3% |
| Yoshida 4 | 0.005% | 0.005% | 0.005% | 0.005% |
| Leapfrog, varied | 0.05% | 0.06% | 0.2% | 2% |

- **One changed line.** Euler and *Euler, swapped* differ only in whether the new speed is used at once. One spirals away, the other goes round for ever.
- **The clever step spoils it.** Shortening the step where it matters sounds right. But going back, the steps would be chosen differently, so it is no longer the same forth and back; and energy drifts. (It can be mended, by choosing the step so that both ways agree.)
- **Energy is not everything.** The lower curve shows how far each is from where it should be. Leapfrog's planet keeps the size and shape of its ellipse. But the ellipse slowly turns, and the planet runs early on it, more every round.
- **Three from rest** (Burrau's problem, 1913). They fall together so closely that every fixed step fails, by factors of a hundred. Only the varied one gets through. The right tool depends on the job.

## References

- Haruo Yoshida, "Construction of higher order symplectic integrators", Physics Letters A 150 (1990).
- Ernst Hairer, Christian Lubich and Gerhard Wanner, *Geometric Numerical Integration* (2006): why, with proofs.
- Alain Chenciner and Richard Montgomery, "A remarkable periodic solution of the three-body problem in the case of equal masses", Annals of Mathematics 152 (2000): the eight.
- Victor Szebehely and Frederick Peters, "Complete Solution of a General Problem of Three Bodies", The Astronomical Journal 72 (1967): Burrau's problem.
