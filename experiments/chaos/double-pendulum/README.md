# Double-Pendulum Swarm

Hundreds of double pendulums, released a millionth of a radian apart. For a
few seconds they swing as one white pendulum; then they fan out into a
rainbow, each its own colour. The inset plots their spread on a log scale:
the straight rise is exponential growth, and its slope is the Lyapunov
exponent, fitted and printed. Click within reach of the pivot to drop the
swarm from there.

## The idea

A double pendulum (one rod hanging from the end of another) is the
simplest chaotic machine you can build. Its state is four numbers, the two
rods' angles θ₁, θ₂ and their rates ω₁, ω₂, and Newton's laws (through the
Lagrangian) fix how they change. For equal 1 m rods and equal masses, with
Δ = θ₁ − θ₂ and D = 3 − cos 2Δ:

    ω₁' = (−3 g sin θ₁ − g sin(θ₁ − 2θ₂) − 2 sin Δ (ω₂² + ω₁² cos Δ)) / D
    ω₂' = 2 sin Δ (2 ω₁² + 2 g cos θ₁ + ω₂² cos Δ) / D

Start many copies with the upper angles spread over a tiny interval. The
**spread** (the root-mean-square distance of their states from the first
one's) grows like e^(λt) while small; on a log scale that is a straight
line of slope λ / ln 10. Once it reaches about a radian it cannot grow
further: the pendulums are as far apart as pendulums get.

## How it works

- [`pendulum.ts`](pendulum.ts): `Swarm` holds every pendulum's state and
  steps them all with classic RK4 (four evaluations of the equations a
  step, error shrinking as the step's fourth power); `spread` measures how
  far apart they are; `reach` turns a click into the two angles that put
  the lower bob there.
- [`main.ts`](main.ts): 1/600 s steps, 10 a frame at time scale 1. Each
  pendulum's rods and its lower bob's trail are added as light in its own
  hue into a buffer: together they add up to white, apart they show their
  colours. The fit uses the samples from 100 times the starting spread up
  to 0.1 radians.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pendulums | 2 to 2000 |
| Starting spread | The upper angles cover 10^x radians |
| Upper and lower rod's angle | Where the swarm starts (degrees from hanging straight down) |
| Time scale | Simulated seconds per second |
| Trails | How slowly the lower bobs' trails fade |

## What to look for

- **One, then many.** Measured from 170°/170° with a millionth-radian
  spread: the swarm holds together for about 5 s and spreads to 0.1
  radians at 5.4 s; the fitted exponent is about 1.6 per second.
- **A billionth of a radian** (the preset) holds together only a few
  seconds longer: measured, the spread reaches 0.1 radians at 12.0 s
  instead of 5.4 s. A thousand times the precision bought under 7 seconds.
- **Low energy (regular)**: small swings (20°/25°) behave almost like two
  coupled springs; the spread grows slowly and steadily (2.2-fold in 30 s)
  instead of exponentially, and the inset's line stays nearly flat.
- **Accuracy is not the issue.** RK4 at 1/600 s keeps each pendulum's energy
  to within 2.5 × 10⁻⁶ of its 29 J/kg over 20 s; the divergence is the
  pendulum's, not the integrator's.

## Limits

- No friction: real pendulums lose energy and eventually stop being
  chaotic.
- The fitted λ is a finite-time estimate from one stretch of motion; the
  true exponent is a long-time average over the whole trajectory.

## References

- Erik Neumann, "Double Pendulum", myPhysicsLab (myphysicslab.com): the
  equations in this form.
- Troy Shinbrot, Celso Grebogi, Jack Wisdom and James A. Yorke, "Chaos in a
  double pendulum", American Journal of Physics 60 (1992).
- Steven H. Strogatz, *Nonlinear Dynamics and Chaos*, second edition
  (2015), chapter 10.
