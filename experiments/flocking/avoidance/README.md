# Passing Without Bumping

People who all walk straight at each other, and get by.

## The idea

You are about to meet someone in a corridor. You step left; so do they. You step right;
so do they. The trouble is that each of you is doing the **whole** of the avoiding, on the
assumption that the other will walk on.

Think in velocities instead of places. For any one other, some of my velocities would lead
to a bump within the next few seconds: they fill a cone. If mine is in it, there is a
smallest change that takes it out. If I make **half** of that change, and trust the other to
make the other half, we both just miss, and neither overdoes it. That is *optimal
reciprocal collision avoidance*, **ORCA**.

With many others there are many such conditions, each saying "keep to this side of this
line". Among the velocities that satisfy them all I take the one nearest to what I wanted.

## How it works

[`orca.ts`](orca.ts):

- `half` works out the line for one other: whether the nearest way out of the cone is by its
  rounded end or its sides.
- `best` solves the small **linear programme**: take the lines one at a time; if the velocity
  so far breaks the new one, the answer must lie on it. If no velocity will do for all, the one
  that breaks the worst least.
- Everyone minds at most the twelve nearest.

The others to compare with: *Each alone* does the whole of the avoiding; *Pushed apart* is
[the evacuation's](../evacuation/README.md) kind of push; *Eyes shut* walks on.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Across a circle, everyone to the opposite side; two streams; four |
| How they avoid each other | The four ways |
| They look ahead | Longer: they step aside sooner and more gently |

## What to look for

Sixty people across a circle:

| | Bumps | Seconds | Extra way | Changing their minds (m/s²) |
|---|---:|---:|---:|---:|
| Half each (ORCA) | 2 | **32** | 22% | **0.7** |
| Each alone | 1 | 68 | 41% | 2.1 |
| Pushed apart | 9 | over 90 | 38% | 0.3 |
| Eyes shut | 1,692 | 12 | none | 0.1 |

- **Two people, each alone**: the dance in the corridor. They get by, trembling.
- **The middle of the circle turns** like a slow roundabout. Nobody decided on that.
- **Two streams** sort themselves into lanes, since following somebody going your way is the
  easiest way not to have to step aside.
- **Politeness jams.** From a perfect circle everyone slowed down alike and stopped for good,
  each waiting for the rest. A few centimetres of unevenness at the start cured it.

## Limits

- Everyone plays by the same rule. Someone who does not is run into half the time.
- Dense crowds need more: with 120 people there are 73 bumps, small ones, in the middle.

## References

- Jur van den Berg, Stephen Guy, Ming Lin and Dinesh Manocha, "Reciprocal n-Body Collision
  Avoidance", Robotics Research (2011): <https://gamma.cs.unc.edu/ORCA/>.
- Paolo Fiorini and Zvi Shiller, "Motion Planning in Dynamic Environments Using Velocity
  Obstacles", International Journal of Robotics Research 17 (1998).
