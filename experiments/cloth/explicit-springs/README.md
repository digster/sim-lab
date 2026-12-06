# Explicit Springs

Hooke's law and Newton's second law, stepped forward in time. The most
direct way to simulate cloth, and the one that explodes.

## The idea

Every spring pulls its two ends towards its rest length:

    F = k (l − l₀) d̂ + c (relative velocity along d̂) d̂

(k the stiffness, c the damping, d̂ the direction between the ends).
Each particle adds up its springs' forces, gravity and the wind, and steps
with **symplectic Euler**: velocity first, then position with the new
velocity,

    v ← v + h F/m,    x ← x + h v.

It is the textbook method, exactly Newtonian, and cheap per step. The
catch is the step size h. A mass m on a spring of stiffness k oscillates at
ω = √(k/m), and symplectic Euler only follows an oscillation if ω h < 2;
beyond that, every step overshoots more than the last and the motion grows
without bound. Cloth particles are light (here 1/576 kg each) and sit on
many springs, so their fastest vibrations are very fast.

## How it works

[`solver.ts`](solver.ts): *Substeps* steps of h = (1/60 s) / substeps each
frame; each step sums every spring's force (bending springs at a tenth of
k: cloth folds easily), adds gravity and wind, and moves the particles;
pinned particles stay put; collisions with the ball and floor push
particles out after each step.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Particles per side, Wind strength | Shared with the other algorithms |
| Spring stiffness | k, in N/m |
| Spring damping | c, in N·s/m |
| Substeps per frame | How finely each frame's 1/60 s is cut |

## What to look for

Measured on 24×24 particles hanging from two corners, 5 seconds:

| k (N/m) | Damping c | Substeps | Result |
|---------|-----------|----------|--------|
| 2000 | 0.5 | 40 (steps of 0.42 ms) | holds |
| 2000 | 0.5 | 30 | explodes |
| 2000 | 0 | 30 | holds |
| 2000 | 1.0 | 40 | explodes |
| 300 | 0.5 | 25 | explodes |
| 300 | 0.1 | 15 | holds (15% stretch) |

- **Stiffness limits the step**: a single spring of k = 2000 on one
  particle would allow steps up to 2/ω = 1.9 ms; the cloth's fastest
  modes, shared among many springs, are several times faster.
- **So does damping**: the damping force is also
  stepped explicitly, and for 1.7-gram particles even c = 1 N·s/m is a
  very fast decay rate (c/m ≈ 580 per second) that a coarse step
  overshoots. Removing damping lets the same stiffness hold at fewer
  substeps; *Too much damping* explodes at the default 40.
- *Too few substeps* (20) and *Too much damping* show the explosion;
  *Soft, lightly damped* shows a softer cloth that holds at 15.
- **Cost**: the most work per frame of the four at its default (2.8 ms in
  Node for 40 substeps), for the springiest result.

## Limits

- Stiff, realistic cloth needs impractically many substeps; real cloth is
  far stiffer than these springs.
- Springs between neighbours give a cloth that stretches a few per cent
  under its own weight (measured: 1.8% final stretch, 8% while swinging).

## References

- Xavier Provot, "Deformation Constraints in a Mass-Spring Model to
  Describe Rigid Cloth Behavior", Graphics Interface (1995).
- Ernst Hairer, Christian Lubich and Gerhard Wanner, "Geometric Numerical
  Integration Illustrated by the Störmer–Verlet Method", Acta Numerica
  (2003), on symplectic Euler and its stability.
