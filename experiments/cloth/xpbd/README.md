# XPBD

Extended position-based dynamics (Macklin, Müller and Chentanez, 2016):
constraints with a compliance, so the cloth is as stiff as you say whatever
the step, solved with many small steps of one pass each (Macklin et al.,
2019). The method in most real-time physics engines today.

## The idea

Position-based dynamics (Müller et al., 2007) projects constraints like
Verlet relaxation, and inherits its flaw: the stiffness you get depends on
iterations and time step. XPBD gives each constraint a **compliance** α
(the inverse of stiffness, here in m/N) and tracks a Lagrange multiplier λ
(the force it applies). For a spring, C = l − l₀, each projection

    α̃ = α / h²
    Δλ = (−C − α̃ λ) / (w₁ + w₂ + α̃)
    x₁ += w₁ Δλ ∇C₁,   x₂ += w₂ Δλ ∇C₂,   λ += Δλ

moves the particles exactly as an implicit spring of stiffness 1/α would
(w the inverse masses). α = 0 is a rigid constraint; larger α, softer.

**Small steps.** With one pass per step, λ starts at zero each time, and
the best use of a fixed budget is many substeps with a single pass each,
rather than few steps with many passes: errors shrink with the step
squared, while extra passes converge slowly.

## How it works

[`solver.ts`](solver.ts): each of *Substeps* steps predicts positions from
velocities and forces, projects every spring once (bending springs ten
times as compliant), takes the velocity from the corrected motion, and
handles collisions.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Particles per side, Wind strength | Shared |
| Stiffness 1/α | The spring stiffness the constraints stand for (N/m) |
| Substeps per frame | Small steps: more converge better |

## What to look for

Measured on 24×24 particles hanging for 5 s (final stretch of the most
stretched spring):

- **Stiff cloth that converges with substeps**: 1/α = 10⁵ gives 17% at 5
  substeps, 4.6% at 10, 0.9% at 20, 1.1% at 40: once there are enough
  steps, it stops changing.
- **A softness that means something**: *Soft* (1/α = 200) gives 5.8% at
  20 substeps and 4.4% at 40: about the same cloth, where Verlet's stretch
  kept halving as passes doubled. With too few substeps (5) it has not
  converged (23%).
- **Never explodes**, at any stiffness.

## Limits

- Converging still takes substeps: very stiff, high-resolution cloth needs
  many.
- One pass per substep with Gauss-Seidel order: corrections spread in the
  order the springs are listed.

## References

- Miles Macklin, Matthias Müller and Nuttapong Chentanez, "XPBD:
  Position-Based Simulation of Compliant Constrained Dynamics", Motion in
  Games (2016).
- Miles Macklin, Kier Storey, Michelle Lu et al., "Small Steps in Physics
  Simulation", Symposium on Computer Animation (2019).
- Matthias Müller, Bruno Heidelberger, Marcus Hennix and John Ratcliff,
  "Position Based Dynamics", Journal of Visual Communication and Image
  Representation (2007).
