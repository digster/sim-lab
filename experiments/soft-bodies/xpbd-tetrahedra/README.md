# XPBD Tetrahedra

Each tetrahedron keeps its edges' lengths and, exactly, its volume, as XPBD
constraints solved in small steps. Squeeze the jelly and it bulges out
sideways instead of shrinking.

## The idea

As in Cloth's XPBD, constraints are projected with a compliance α (the
inverse of stiffness) so the result means the same whatever the step. Two
kinds here:

- **Edges**: C = l − l₀ for every tetrahedron edge, with a modest
  stiffness: jelly is soft.
- **Volumes**: for each tetrahedron with corners x₁…x₄,
  C = V − V₀,  V = (x₂ − x₁)·((x₃ − x₁) × (x₄ − x₁)) / 6,
  with each corner's gradient the cross product of the two edges of the
  opposite face, divided by 6. One projection moves all four corners along
  their gradients by Δλ = −C / (Σ wᵢ |∇ᵢC|² + α/h²). With α = 0 (the
  default) the volume is a hard constraint.

The volume constraint is what a spring lattice lacks: to lose volume, a
tetrahedron must fight it, so the body bulges where it is squeezed and
cannot be crushed flat or turned inside out.

## How it works

[`solver.ts`](solver.ts): each of *Substeps* steps predicts positions,
projects every edge once, then every tetrahedron's volume once, takes the
velocity from the corrected motion, and applies the shared floor, walls,
plate and grab.

**The compliance's scale.** A first version gave the volume constraint a
compliance of 10⁻⁵, which sounds stiff; but a tetrahedron's volume
gradient here is tiny (|∇C|² about 10⁻⁵ m⁴, and Σ wᵢ|∇ᵢC|² about 0.016), so
α/h² swamped it and the constraint was about 0.4% effective: the cube was
crushed flat. *Volume softness* is in units of 10⁻⁹ for that reason.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Particles per side | Shared |
| Edge stiffness 1/α | How firmly edges keep their length (N/m) |
| Volume softness | The volume constraints' compliance, ×10⁻⁹: 0 incompressible |
| Substeps per frame | Small steps: more converge better |

## What to look for

- **It bulges.** Press Space: the plate squeezes it and it spreads
  sideways. Measured (the property test's press to half its height):
  volume stays at 92% under the plate, returns to 100% after release, and
  no tetrahedron ends up inside out.
- **Why softer edges.** Squashing a cube to half its height means
  stretching it about 40% sideways; with stiff edges and incompressible
  volume, the two kinds of constraint fight and, a pass at a time, neither
  wins (edges of 2000 N/m at 10 substeps kept only 71% of the volume; *Firm*,
  5000 N/m at 20 substeps, keeps 77%). Soft edges (500 N/m) and 20
  substeps let the volume hold.
- **Compressible** (softness 300): a sponge rather than a jelly.

## Limits

- Cost: two kinds of constraint over every tetrahedron, 20 times a frame
  (1.23 ms a frame in Node, the most here).
- One pass per substep with Gauss-Seidel order.
- Edges and volumes are not a full elastic material model (a finite
  element model would set its behaviour from Young's modulus and Poisson's
  ratio).

## References

- Miles Macklin, Matthias Müller and Nuttapong Chentanez, "XPBD:
  Position-Based Simulation of Compliant Constrained Dynamics", Motion in
  Games (2016).
- Matthias Müller, "Ten Minute Physics" (video tutorials and code, from
  2021), the soft-body episodes: the volume constraint as used here.
- Miles Macklin, Kier Storey, Michelle Lu et al., "Small Steps in Physics
  Simulation", Symposium on Computer Animation (2019).
