# Six-Axis Arm (3D)

A factory arm that is told, sixty times a second, where its hand should be and
which way it should point, and works out its joints itself.

## The idea

A hand in space has six things to get right: three of place, three of direction.
Six joints are just enough, which is why factory arms have six. The method is
damped least squares, as in [Jacobian Methods](../jacobian/README.md), with a
6 × 6 matrix instead of 2 × 2.

Just enough is not always enough. When joint 5 is straight, joints 4 and 6 turn
about the same line and one way of turning the hand is lost. That is the
**wrist singularity**, and a hand that is led through it asks two joints to whip
round by half a turn in no time. Damping lets the hand stray a little instead. A
**seventh joint** (your own arm has seven) gives a way round: the elbow can swing
while the hand stays put.

## How it works

- [`chain.ts`](chain.ts): `place` multiplies out the turns. `columns` is the
  Jacobian: for a joint with axis `w` at `p`, the hand moves by `w × (hand − p)`
  and turns by `w`. `between` gives the turn still to be made as an axis times
  an angle, and `reach` solves for the joints. A radian counts as much as 30 cm.
- [`jobs.ts`](jobs.ts): the jobs, as a list of places. Between two of them the
  hand speeds up and slows down by the *minimum jerk* curve,
  `10t³ − 15t⁴ + 6t⁵`, which is close to how people move theirs.

Each frame starts from the joints as they are, so four rounds are plenty.

## Parameters and controls

| | |
|---|---|
| Job | Stacking boxes and unstacking them, drawing, or following (Shift-drag) |
| Board leans back | Nearly flat is easy; at 26° the pen lines up with the forearm |
| A seventh joint | In the upper arm; what it spares goes to *Drift to a comfortable pose* |
| Damping, How much | λ, in metres |

## What to look for

Drawing round the flower, at worst:

| Board | Joints | Damping | Hand off by | Fastest joint |
|---|---|---|---:|---:|
| 69° | six | 0.06 | 0.0 mm | 92°/s |
| 26° | six | none | 0.0 mm | **1,128°/s** |
| 26° | six | 0.06 | 5.7 mm | 486°/s |
| 26° | six | 0.2 | 19.1 mm | 188°/s |
| 26° | seven | 0.06 | 1.8 mm | 165°/s |

- **Joints 4 and 6 mirror each other** in the chart as the wrist straightens:
  one whips one way and the other back.
- **Freedom of the hand** (Yoshikawa's measure) falls to almost nothing just
  before.
- **The seventh joint** never lets it come to that.

## Limits

- No weights and no motors: the joints go wherever they are asked, at once.
- It does not look out for itself. Lead it into its own base and it goes.
- A factory arm with this kind of wrist has a formula with up to eight answers,
  and would use it; this method works for any arm.

## References

- Richard Murray, Zexiang Li and Shankar Sastry, *A Mathematical Introduction
  to Robotic Manipulation* (1994).
- Tamar Flash and Neville Hogan, "The coordination of arm movements: an
  experimentally confirmed mathematical model", Journal of Neuroscience 5
  (1985): minimum jerk.
