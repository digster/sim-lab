# GPU Fluid

Stable Fluids on the GPU, at half the pane's resolution for the velocity
and full resolution for the dye: a chain of six stateful-shader passes per
step, as in Mark Harris's *GPU Gems* chapter. Drag to push the fluid; *View*
shows the solver's own buffers.

## The idea

The method is the one in [Stable Fluids](../stable-fluids/README.md):
advect, add forces, make divergence-free with a pressure solve. On the GPU
every cell updates in parallel, so each piece becomes a full-screen pass
that reads the previous buffers and writes a new one. Gauss-Seidel (which
updates in place, cell by cell) becomes **Jacobi** iteration, which reads
only the last iteration and so parallelises.

**Vorticity confinement** (Fedkiw, Stam and Jensen 2001) adds back the
small swirls that numerical damping smears away: it measures the vorticity
`ω = ∇ × u`, finds the direction `N` towards stronger vorticity, and pushes
the flow with `ε (N × ω)`, which spins each vortex up around its core.

## How it works

The manifest lists six buffers, in the order the passes run each step
(each reads the latest contents of the buffers before it):

| Buffer (file) | Does |
|---------------|------|
| `velocity` ([`velocity.frag`](velocity.frag)) | Advects the last divergence-free velocity by itself (semi-Lagrangian), adds vorticity confinement, the pointer's drag and the two jets; zero at the walls |
| `divergence` ([`divergence.frag`](divergence.frag)) | ∇·u, by central differences |
| `pressure` ([`pressure.frag`](pressure.frag)) | One Jacobi iteration of ∇²p = ∇·u, repeated 30 times per step (`repeat = 30`), warm-started from the previous step's solution |
| `projected` ([`project.frag`](project.frag)) | u − ∇p: the divergence-free velocity |
| `dye` ([`dye.frag`](dye.frag)) | The dye, advected by the projected velocity at full resolution, fading slowly, fed by the pointer and the jets |
| `pointer` ([`pointer.frag`](pointer.frag)) | A 1×1 buffer remembering last frame's pointer, so the velocity pass knows which way a drag moved |

[`common.glsl`](common.glsl) is a library every pass includes: a clamped
texel fetch (`CELL`, a macro because a buffer cannot be passed to a GLSL
function here), the curl, colours and the jets. [`image.frag`](image.frag)
shows the dye, or the velocity (direction as hue), pressure, vorticity or
the divergence left after projection.

Velocity and dye are 16-bit float buffers with linear filtering, which the
semi-Lagrangian lookups need; pressure is 32-bit.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Steps per frame | Simulation speed |
| Vorticity confinement | ε: 0 is plain Stable Fluids; higher keeps more, smaller swirls |
| Velocity kept per step | Damping of the motion |
| Dye kept per step | How long the dye lasts |
| Ambient jets | Two swaying jets from the bottom |
| View | Dye, velocity, pressure, vorticity, or leftover divergence |

## What to look for

- **Confinement.** *Calm* turns it off: the plumes become smooth and
  blurry. The default keeps curling detail, like real smoke.
- **Pressure.** *View: Pressure* is high where flows collide, low in
  vortex cores and behind obstacles.
- **Divergence after projection** should be nearly black: 30 Jacobi
  iterations do not converge fully, which shows as faint structure.
- **Compare with Stable Fluids** (**Compare with…**): the same method, a
  much finer grid.

## Limits

- Jacobi converges slowly; 30 iterations leave some divergence. Multigrid
  or conjugate gradients solve it properly.
- Collocated grid and first-order advection, as in Stable Fluids;
  vorticity confinement adds energy back artificially, and too much of it
  turns noisy.
- Simulation speed is per frame: it runs faster on a 120 Hz display.

## References

- Mark J. Harris, ["Fast Fluid Dynamics Simulation on the GPU"](https://developer.nvidia.com/gpugems/gpugems/part-vi-beyond-triangles/chapter-38-fast-fluid-dynamics-simulation-gpu), *GPU Gems*, chapter 38 (2004).
- Ronald Fedkiw, Jos Stam and Henrik Wann Jensen, "Visual Simulation of
  Smoke", SIGGRAPH (2001): vorticity confinement.
- Jos Stam, "Stable Fluids", SIGGRAPH (1999).
