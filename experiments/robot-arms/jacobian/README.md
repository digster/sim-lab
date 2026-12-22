# Jacobian Methods

How the hand moves for a small turn of each joint, used backwards.

## The idea

Turn joint `i` by a little. The hand moves at right angles to the line from the
joint to it, further the longer the line. Write these small moves side by side
as columns and you have the **Jacobian** `J`: for small turns `Δθ` the hand moves
by `J Δθ`.

We want the reverse: turns that move the hand by `e`, towards the target. There
are only two numbers in `e` and as many unknowns as joints, so something must
choose:

- **Transpose**: `Δθ = α Jᵀ e`. Imagine pulling the hand towards the target
  and letting every joint give as it is pushed. Never wrong, never quick.
- **Pseudoinverse**: `Δθ = Jᵀ (J Jᵀ)⁻¹ e`. The smallest turns that do it
  exactly. But where `J Jᵀ` can hardly be inverted, exactness costs enormous
  turns.
- **Damped least squares**: `Δθ = Jᵀ (J Jᵀ + λ²)⁻¹ e`. A little less exact, on
  purpose: near such places it would rather be late than wild.

## How it works

[`jacobian.ts`](jacobian.ts). In the plane `J Jᵀ` is 2 × 2 and inverted by
hand. The error is shortened first (*Goes for at most*), since `J` is only true
close by. `spare` finds turns that leave the hand where it is (the **null
space**): with *Evens out its bends* they are used to keep the curve even.

The **ellipse** at the hand is `J Jᵀ` drawn: long where the hand moves easily,
short where it does not. An arm stretched straight cannot move its hand further
out, and the ellipse is flat: a **singularity**.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Method | The three |
| Damping | λ. Small acts like the pseudoinverse |
| Goes for at most | Larger is quicker until it is nonsense |
| Evens out its bends | Null-space motion |
| Ease ellipse, What each joint does | The pictures of `J` |

## What to look for

- **Drag the target out of reach.** The arm stretches after it, the ellipse goes
  flat; the pseudoinverse starts to thrash and the damped arm just points.
- **Transpose crawls** the last centimetres when the ellipse is thin: 33 rounds
  against 8.
- **The violet arrows** (*What each joint does*) are the columns of `J`. The
  first joint's is the longest: it swings the whole arm.
- **Following with even bends**: the arm keeps one smooth curve while its hand
  runs round.

## Limits

- Each step trusts a straight-line picture of a round world.
- Joint stops are only clipped, which can leave it pressing against one.

## References

- Samuel Buss, "Introduction to Inverse Kinematics with Jacobian Transpose,
  Pseudoinverse and Damped Least Squares Methods" (2004).
- Yoshihiko Nakamura and Hideo Hanafusa, "Inverse kinematic solutions with
  singularity robustness for robot manipulator control", Journal of Dynamic
  Systems, Measurement, and Control 108 (1986).
- Tsuneo Yoshikawa, "Manipulability of Robotic Mechanisms", International
  Journal of Robotics Research 4 (1985): the ellipse.
