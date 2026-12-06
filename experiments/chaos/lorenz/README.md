# Lorenz Attractor

Edward Lorenz's three equations, with tens of thousands of points released
together in a tiny ball. The ball stretches into a ribbon, the ribbon wraps
around both wings of the butterfly, and the points spread over the whole
attractor; one point's trail shows a single path switching wings with no
pattern. Drag to orbit, scroll to zoom, click to release the cloud again.

## The idea

In 1963 Edward Lorenz cut a model of convection (a layer of fluid heated
from below) down to three equations:

    x' = σ (y − x),   y' = x (ρ − z) − y,   z' = x y − β z

x is how fast the fluid rolls, y and z how the temperature varies. ρ is the
heating. With σ = 10 and β = 8/3:

- below ρ = 1 the fluid stays still;
- above it, it rolls steadily one way or the other (two fixed points), and
  up to ρ ≈ 13.9 every orbit spirals straight into one;
- from about 13.9 to 24.7 orbits can wander chaotically for a long time
  before settling (transient chaos);
- above about 24.7, at Lorenz's ρ = 28, the rolls never settle: the motion
  falls onto a **strange attractor**, a fractal set of zero volume, and
  wanders over it forever, switching wings unpredictably;
- at much higher ρ, windows of periodic motion appear (ρ ≈ 99.96 is one).

Nearby points on the attractor separate at a rate of about e^(0.906 t).

## How it works

- [`lorenz.ts`](lorenz.ts): `Cloud` steps any number of points with RK4
  (step 0.002); `lyapunov` measures the largest Lyapunov exponent by
  following two trajectories 10⁻⁸ apart and pulling the second back every
  0.1 time units, summing the log of the stretch (Benettin et al., 1980).
- [`main.ts`](main.ts): 10 steps (0.02 time units) a frame at speed 1; the
  points drawn as WebGL2 points whose light adds up, each with its own hue;
  point 0's last 6000 positions as a white line.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Points | 1 to 100,000 |
| Starting ball's radius | 10^x of Lorenz's units, around (1, 1, 20) |
| ρ, σ, β | The equations' constants; changing them reshapes the motion without restarting |
| Speed | Time units per frame, in fiftieths |
| One point's trail | The white line |

## What to look for

- **Sensitive dependence.** At the defaults (a ball 0.01 across), the cloud
  is a short streak after 4 s and spread over the whole attractor after
  12 s.
- **The exponent.** Measured with `lyapunov` over 500 time units: 0.912
  (the published value is about 0.906).
- **Settles (ρ 14)**: every point spirals into one of the two fixed points
  (λ = −0.40). **Chaos, then settles (ρ 22)**: the cloud wanders as if
  chaotic, then points drop into the fixed points one by one: measured, 17%
  of them by 50 time units, 65% by 100 and 94% by 200 (at speed 1, 100
  time units is about 80 seconds; raise the speed). **Periodic (ρ 99.96)**:
  the cloud collapses onto a single closed loop (λ ≈ 0).

## Limits

- RK4 with a fixed step: accurate enough here, but over long times any
  numerical trajectory is itself only a shadow of a true one (chaos
  magnifies round-off just as it magnifies initial differences).
- The three equations are a caricature of convection, not a model of it.

## References

- Edward N. Lorenz, "Deterministic nonperiodic flow", Journal of the
  Atmospheric Sciences 20 (1963).
- Colin Sparrow, *The Lorenz Equations: Bifurcations, Chaos, and Strange
  Attractors* (1982).
- James L. Kaplan and James A. Yorke, "Preturbulence: a regime observed in a
  fluid flow model of Lorenz", Communications in Mathematical Physics 67
  (1979): transient chaos.
- Giancarlo Benettin, Luigi Galgani, Antonio Giorgilli and Jean-Marie
  Strelcyn, "Lyapunov characteristic exponents for smooth dynamical
  systems", Meccanica 15 (1980).
- Warwick Tucker, "A rigorous ODE solver and Smale's 14th problem",
  Foundations of Computational Mathematics 2 (2002): a computer-assisted
  proof that the attractor exists.
