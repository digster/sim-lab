# Phase-Field Dendrite

A crystal growing into undercooled water, simulated with Kobayashi's
phase-field model: two fields, a few lines of PDE, and a dendrite with
side branches.

## The idea

A **phase field** `p` marks where the ice is: 1 in ice, 0 in water, with a
smooth step a few cells wide between them, so there is no sharp interface
to track. The water starts **undercooled** (below freezing: temperature 0,
with melting at 1). Kobayashi's equations (1993):

```
τ ∂p/∂t = ∂/∂y(ε ε' ∂p/∂x) − ∂/∂x(ε ε' ∂p/∂y) + ∇·(ε² ∇p) + p(1 − p)(p − ½ + m(T))
∂T/∂t   = ∇²T + K ∂p/∂t
```

- The last term of the first equation pushes `p` towards ice where it is
  colder than melting and towards water where it is warmer:
  `m(T) = (α/π) atan(γ (1 − T))`.
- The `ε` terms are the interface's stiffness (surface tension), which
  depends on the interface's direction `θ` with the crystal's symmetry:
  `ε(θ) = ε̄ (1 + δ cos(j (θ − θ₀)))`, `j = 6` for ice. The directions where it
  is strongest grow fastest.
- Freezing releases **latent heat** `K` per unit of ice, which warms the
  water at the front; the front can only advance as fast as heat diffuses
  away. A bump that sticks out into cold water sheds heat faster and grows
  faster: the instability that makes dendrites.
- A little noise in the growth term starts side branches.

## How it works

Two buffer passes per step (320×320 cells, 32-bit floats):

- [`aniso.frag`](aniso.frag): the phase field's gradient, its direction
  `θ`, and from them `ε²`, `ε ε' ∂p/∂x`, `ε ε' ∂p/∂y`.
- [`field.frag`](field.frag): the update of `p` and `T` by explicit Euler
  steps, with Kobayashi's own parameters (`τ = 0.0003`, `ε̄ = 0.01`,
  `Δx = 0.03`, `Δt = 0.0002`, `α = 0.9`, `γ = 10`). The pointer plants new
  seeds.
- [`image.frag`](image.frag): ice shaded by the slope of `p`; or the
  temperature.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Symmetry | Six-fold (ice) or four-fold (a cubic crystal, as in Kobayashi's figures) |
| Anisotropy (δ) | How strongly the stiffness prefers its directions; 0 grows "seaweed" |
| Latent heat (K) | More heat to remove: slower, thinner, more branched growth |
| Noise | Seeds side branches |
| Steps per frame | Simulation speed |
| Show | The crystal, or the temperature (latent heat glows orange round it) |

## What to look for

- **Arms, then branches.** The arms appear first along the strong
  directions; side branches sprout off them a little behind each tip.
- **Heat.** *Show: Temperature*: the water round the crystal is warmed by
  the heat it released; the tips push into the coldest water.
- **No anisotropy, no snowflake.** *Seaweed*: the front still fingers, but
  in no particular direction.
- **Cubic.** *Cubic dendrite (Kobayashi's figure)*: four arms with parallel
  side branches, as in his paper.

## Limits

- Explicit time steps: stable only for small `Δt`; Kobayashi's grid and
  step are kept, so the domain is small and the crystal soon reaches its
  edges.
- `∇·(ε² ∇p)` is approximated by `ε² ∇²p`, as in most implementations.
- Two dimensions; real dendrites are three-dimensional.

## References

- Ryo Kobayashi, "Modeling and numerical simulations of dendritic crystal
  growth", Physica D 63 (1993).
- William J. Boettinger et al., "Phase-Field Simulation of Solidification",
  Annual Review of Materials Research (2002).
