# Verlet Relaxation

Positions only, no velocities: move every particle by its last motion plus
gravity, then go through the springs a few times pulling each pair back to
its rest length. Thomas Jakobsen's method for *Hitman: Codename 47*'s
ragdolls (2001), and behind countless cloth demos since.

## The idea

**Verlet integration** stores where each particle is and where it was last
step, and moves it by the difference:

    x_new = x + (x − x_prev)(1 − drag) + a h²

The velocity is implicit in the two positions. Then, instead of springs as
forces, treat them as **constraints**: each pair of particles should be its
rest length apart. Go through the springs and move each pair's ends
straight towards or away from each other, each by its share (by inverse
mass) of the error. Fixing one spring disturbs its neighbours, so go
through them all several times (relaxation, as in Gauss-Seidel).

Because positions are moved directly, nothing can blow up: however stiff
you want the cloth, the correction never overshoots. The cost is physical
meaning: how stiff the cloth is depends on how many passes you make and on
the time step, not on any material constant.

## How it works

[`solver.ts`](solver.ts): one Verlet step per frame, then *Relaxation
passes* passes over every spring (bending springs corrected at a tenth of
the strength), each moving the ends by *Correction per pass* times the
error. Velocities for collisions and wind are taken from the motion.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Particles per side, Wind strength | Shared |
| Relaxation passes per frame | More passes: stiffer cloth |
| Correction per pass | 1 moves the ends all the way back each time |
| Drag | Fraction of the motion lost each step |

## What to look for

- **Stiffness from iterations** (measured, 24×24 hanging for 5 s, final
  stretch of the most stretched spring): 1 pass 277%, 5 passes 81%,
  10 passes 40%, 20 passes 22%, 40 passes 11%. *Few passes* (3) hangs like
  rubber. Information crosses the cloth one spring per pass, so a 24-wide
  cloth needs many passes to feel its pins.
- **Never explodes**: try any setting.

## Limits

- Stiffness is not a material property: change the frame rate or the
  number of passes and the cloth changes. XPBD fixes this.
- Long chains of constraints converge slowly (the stretch numbers above).

## References

- Thomas Jakobsen, "Advanced Character Physics", Game Developers
  Conference (2001).
- Loup Verlet, "Computer 'Experiments' on Classical Fluids", Physical
  Review (1967).
