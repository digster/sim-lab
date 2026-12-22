# Cloth

One cloth, four ways to move it; and then three things cloth has to put up
with. The same grid of particles joined by springs is stepped by explicit
springs, Verlet relaxation, XPBD and implicit Euler, hanging from two
corners, draped over a ball or flying as a flag. After that, with the best of
the four, cloth lies on itself, is cut and torn, and is sewn into clothes that
somebody wears. Drag to orbit, scroll to zoom.

## The problem

Cloth barely stretches but bends and folds easily. Modelled as particles
joined by springs, that means very **stiff** springs on very **light**
particles, which is exactly what simple time stepping cannot handle: the
stiffer the springs, the faster they vibrate, and the smaller the step must
be to follow them. Every method here is an answer to that:

- take tiny steps (**explicit springs**);
- stop treating springs as forces and pull particles back into place
  (**Verlet relaxation**), and make that physically consistent (**XPBD**);
- step with the forces at the end of the step and solve for them
  (**implicit Euler**).

## The algorithms

All four share [`shared/`](shared): the cloth
([`cloth.ts`](shared/cloth.ts): an n×n grid, 1 kg in all, with
structural, shear and bending springs, after Provot 1995; the scenes; the
ball and floor; gusting wind), the WebGL2 view ([`view.ts`](shared/view.ts))
and the loop ([`sketch.ts`](shared/sketch.ts)). Each algorithm's
`solver.ts` is one step. Numbers below are for 24×24 particles hanging from
two corners for 5 seconds (measured with the property tests' helpers).

| Algorithm | Springs are | Stable | Stiffness set by | Cost per frame (Node) |
|-----------|-------------|--------|------------------|-----------------------|
| [Explicit Springs](explicit-springs/README.md) | Forces | Only for small steps: 40 substeps hold at k = 2000 N/m, 30 explode (damping limits the step too) | k, if it survives | 2.8 ms (40 substeps) |
| [Verlet Relaxation](verlet/README.md) | Constraints, relaxed in passes | Always | The number of passes: 40% stretch at 10 passes, 11% at 40 | 1.4 ms (20 passes) |
| [XPBD](xpbd/README.md) | Constraints with a compliance | Always | 1/α, once converged: 0.9% stretch at 1/α = 10⁵ | 1.7 ms (20 substeps) |
| [Implicit Euler](implicit/README.md) | Forces, solved for at the step's end | Always, even k = 5·10⁵ in one step | k: 5% stretch at 500 N/m, 0.6% at 5000 | 2.2 ms (30 CG iterations) |

### What cloth has to put up with

Moving is half of it. Real cloth is a thing among things. Three more algorithms
take XPBD for granted and share a cloth of any shape
([`fabric.ts`](shared/fabric.ts): a mesh of triangles, with capsules to fall on):

| Algorithm | The trouble | The answer | Work a frame (Node) |
|-----------|-------------|------------|------|
| [Cloth on Cloth](self-collision/README.md) | Folds pass through each other: nothing tells one part of a cloth that another is there | Every corner looks for others near by, in a grid | 6 ms (ribbon), 28 ms (towel, all of it touching) |
| [Cut and Torn](tearing/README.md) | A mesh is one piece for ever | One corner becomes two, and its triangles are shared out | 5 to 9 ms |
| [Sewn and Worn](garment/README.md) | Clothes are not cut in the shape of a body, but flat | Seams that pull shut, round a figure that then moves | 10 to 13 ms |

## What to look for

- **The explosion.** Explicit Springs, *Too few substeps*: the cloth
  shatters within a frame. Then compare its 40 substeps a frame with
  implicit Euler's single step at a hundred times the stiffness.
- **Stretch.** Verlet with *Few passes* hangs like a rubber sheet; raise
  the passes and it tightens. XPBD's stiffness slider means the same thing
  whatever the substeps (once there are enough to converge).
- **Damping.** Implicit Euler swings less and settles sooner: stepping with
  the end-of-step forces takes energy out (measured kinetic energy one
  second after release: 1.3 J, against 4.8 J for XPBD and 5.0 J for
  explicit springs).
- **Scenes.** *Draped over a ball* (friction holds it on), *Flag in the
  wind* (wind pushes on each patch of cloth according to how squarely it
  faces the wind, so the flag streams and ripples).

- **Turn off *Cloth meets itself*** in Cloth on Cloth and wring the towel: it
  winds up into nothing.

The property tests ([`tests/cloth.test.mjs`](tests/cloth.test.mjs) and
[`tests/fabric.test.mjs`](tests/fabric.test.mjs), run by
`scripts/experiment-tests.sh`) check these claims: the explicit threshold,
Verlet's dependence on passes, XPBD's and implicit Euler's stiffness, and
that nothing ends up inside the ball or under the floor; and for the last
three, that folds do not pass through each other, that a cut loses neither
cloth nor weight, and that all five garments close and stay on.

## Further reading

- Xavier Provot, "Deformation Constraints in a Mass-Spring Model to
  Describe Rigid Cloth Behavior", Graphics Interface (1995).
- David Baraff and Andrew Witkin, "Large Steps in Cloth Simulation",
  SIGGRAPH (1998).
- Thomas Jakobsen, "Advanced Character Physics", Game Developers
  Conference (2001).
- Miles Macklin, Matthias Müller and Nuttapong Chentanez, "XPBD:
  Position-Based Simulation of Compliant Constrained Dynamics", Motion in
  Games (2016).
- Robert Bridson, Ronald Fedkiw and John Anderson, "Robust Treatment of
  Collisions, Contact and Friction for Cloth Animation", SIGGRAPH (2002).
- Miles Macklin, Kier Storey, Michelle Lu et al., "Small Steps in Physics
  Simulation", Symposium on Computer Animation (2019).
