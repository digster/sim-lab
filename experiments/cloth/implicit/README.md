# Implicit Euler

Springs as forces, as in Explicit Springs, but stepped with the forces at
the end of the step (Baraff and Witkin, "Large Steps in Cloth Simulation",
1998). A linear system every frame, solved by conjugate gradients, and in
return stable at any stiffness in one step.

## The idea

Explicit Euler steps with the forces at the start of the step; when the
springs are stiff, those forces are out of date almost at once and the
step overshoots. Implicit (backward) Euler uses the forces at the **end** of
the step:

    v(t+h) = v + h M⁻¹ f(x(t+h)),   x(t+h) = x + h v(t+h).

The end positions are unknown, so linearise the forces around now,
f(x + Δx) ≈ f + K Δx with K = ∂f/∂x the stiffness matrix, and solve for the
change in velocity:

    (M − h² K) Δv = h (f + h K v).

For springs, (M − h²K) is symmetric, and positive definite if each
spring's matrix
K_s = −k [ d̂d̂ᵀ + max(1 − l₀/l, 0) (I − d̂d̂ᵀ) ]
drops the term that turns negative when the spring is compressed (Choi and
Ko, 2002). Then **conjugate gradients** solves it using only products K·u,
computed spring by spring, without ever building the matrix.

## How it works

[`solver.ts`](solver.ts): forces now (springs, bending at a tenth of k,
gravity, wind); the right-hand side; up to *Conjugate-gradient iterations*
of CG from Δv = 0 (stopping early once the residual falls 10⁵ times);
then v and x updated. Pinned particles are held by zeroing their rows.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Particles per side, Wind strength | Shared |
| Spring stiffness | k, in N/m |
| Conjugate-gradient iterations | How exactly the system is solved each step |
| Steps per frame | 1 is enough; more only reduce the damping |

## What to look for

Measured, 24×24 hanging for 5 s, one step per frame:

- **Stiffness that means what it says**: final stretch 5.1% at k = 500,
  0.6% at 5000, 0.12% at 50,000.
- **No explosion**: *Very stiff* (k = 500,000) in a single 1/60 s step a
  frame, where Explicit Springs at k = 2000 needs 40.
- **Numerical damping**: the cloth swings less and settles sooner than
  with the other methods (kinetic energy one second after release: 1.3 J,
  against 4.8 J with XPBD); backward Euler removes energy, more with
  larger steps.
- **Cost**: 2.2 ms a frame in Node, about the same whatever the stiffness.

## Limits

- Damped: lively motion needs smaller steps or a less dissipative scheme
  (BDF2, or a symplectic method with stiff constraints).
- The linearisation and the dropped compression term make it inexact for
  large deformations in one step.
- Each step solves a linear system; CG converges more slowly for stiffer
  springs and finer cloth.

## References

- David Baraff and Andrew Witkin, "Large Steps in Cloth Simulation",
  SIGGRAPH (1998).
- Kwang-Jin Choi and Hyeong-Seok Ko, "Stable but Responsive Cloth", SIGGRAPH
  (2002).
- Jonathan Richard Shewchuk, "An Introduction to the Conjugate Gradient
  Method Without the Agonizing Pain" (1994).
