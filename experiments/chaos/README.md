# Chaos

Systems that follow exact rules, with nothing random in them, and still
cannot be predicted: a swarm of double pendulums released a millionth of a
radian apart, the Lorenz attractor, the logistic map's road from order to
chaos, Lyapunov fractals, and strange attractors drawn from hundreds of
millions of points.

## The problem

A deterministic system's future is fixed by its present. But if two
states that start a distance δ apart drift apart like δ e^(λt), with λ > 0,
then knowing the start to 10 decimal places buys only about 23/λ units of
time before the prediction is worthless (10 decimal places is a factor of
e^23). λ, the **largest Lyapunov exponent**, measures this: negative, nearby
states converge (a stable rest point or cycle); zero, they keep their
distance (regular, periodic motion); positive, chaos. The algorithms here
show it four ways:

- watch it happen: a swarm of nearly identical double pendulums, a cloud of
  nearly identical Lorenz states;
- measure it: the pendulum swarm fits λ to its spread, the bifurcation
  diagram plots λ for every parameter value, the Lyapunov fractal colours
  a whole plane of parameters by it;
- see what chaos leaves behind: strange attractors, the fractal sets that
  chaotic orbits wander over forever.

## The algorithms

| Algorithm | System | Runtime | Shows |
|-----------|--------|---------|-------|
| [Double-Pendulum Swarm](double-pendulum/README.md) | Two rods, one hanging from the other | TypeScript, RK4 | Divergence you can see, and λ fitted to it |
| [Lorenz Attractor](lorenz/README.md) | Three equations of convection | TypeScript + WebGL2, RK4 | A cloud smeared over a strange attractor; ρ turns the chaos on and off |
| [Bifurcation Diagram](bifurcation/README.md) | The logistic map x → r x (1 − x) | GLSL, accumulating | Period doubling into chaos, and λ(r) beneath it |
| [Lyapunov Fractal](lyapunov-fractal/README.md) | The logistic map with r alternating between a and b | GLSL | λ over a whole plane of (a, b) |
| [Strange-Attractor Density](attractor-density/README.md) | Clifford and de Jong maps | C | An attractor's fine structure from hundreds of millions of points |

Measured ([`tests/chaos.test.mjs`](tests/chaos.test.mjs) `--report`): the
Lorenz system's largest exponent comes out at 0.912 per time unit (the
published value is about 0.906), and −0.40 at ρ = 14, where every orbit
settles. A pendulum swarm a millionth of a radian apart, released from
170°/170°, spreads to 0.1 radians in 5.4 s; one released from 20°/25°
(small swings) has spread only 2.2-fold after 30 s.

## What to look for

- **Order first, then chaos.** The pendulums and the Lorenz cloud move as
  one for several seconds, because the differences grow exponentially but
  start tiny. Then they part, quickly.
- **The rate is the point.** Spread starting at 10⁻⁹ instead of 10⁻⁶ (the
  pendulum's *A billionth of a radian*): a thousand times more precision
  buys under 7 more seconds (measured: 0.1 radians at 12.0 s instead of
  5.4 s).
- **Chaos needs energy, or the right parameter.** The pendulum's *Low energy*
  preset and the Lorenz system at ρ = 14 are not chaotic at all; the
  bifurcation diagram shows exactly where along r chaos starts, and the
  windows of order inside it.
- **Universality.** The logistic map and the sine map double their periods
  at different values of r, but the intervals shrink by the same factor,
  Feigenbaum's δ ≈ 4.669, as for every smooth map with a single hump.

## Further reading

- Edward N. Lorenz, "Deterministic nonperiodic flow", Journal of the
  Atmospheric Sciences 20 (1963).
- Robert M. May, "Simple mathematical models with very complicated
  dynamics", Nature 261 (1976): the logistic map.
- Mitchell J. Feigenbaum, "Quantitative universality for a class of
  nonlinear transformations", Journal of Statistical Physics 19 (1978).
- Steven H. Strogatz, *Nonlinear Dynamics and Chaos*, second edition
  (2015): the best introduction to all of the above.
- Giancarlo Benettin, Luigi Galgani, Antonio Giorgilli and Jean-Marie
  Strelcyn, "Lyapunov characteristic exponents for smooth dynamical
  systems", Meccanica 15 (1980): how to compute λ.
- James Gleick, *Chaos: Making a New Science* (1987): the story.
