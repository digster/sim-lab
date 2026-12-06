# Gear Pair

Two involute spur gears in mesh, drawn true to shape. Their teeth touch
only along one straight line, so the speed ratio is exact at every angle
and the force between them always points the same way.

## The idea

An **involute** is the curve traced by the end of a taut string unwound
from a circle, the **base circle**. Give two gears involute teeth on base
circles of radii rb1 and rb2, and every contact between their teeth lies
on one line, tangent to both base circles: the **line of action**. Along
it the contact moves at rb1 ω1 = rb2 ω2, so the speeds keep the ratio of
the base circles, which is the ratio of the tooth counts:

    ω1 / ω2 = rb2 / rb1 = z2 / z1

The line of action passes through the **pitch point** P, where the pitch
circles (diameter m z, for module m) touch, at the **pressure angle** φ
(20° on most gears today) to their common tangent. The tooth force lies
along the line, F = T1 / rb1: part of it turns the gear, part of it
pushes the shafts apart.

Contact starts where gear 2's tip circle crosses the line (the approach)
and ends where gear 1's does (the recess). Contacts follow each other one
**base pitch** pb = 2π rb1 / z1 apart, so the **contact ratio**, the path
of contact's length over pb, is how many pairs of teeth share the load on
average. Above 1 the next pair is in mesh before the last lets go; most
gears are designed for 1.4 to 1.8.

The teeth roll on each other only at P; elsewhere they slide, at
(ω1 + ω2) times the distance from P. That sliding is where most of the
mesh's 1% loss goes.

## How it works

[`../shared/involute.ts`](../shared/involute.ts) builds each gear's outline:
each flank at radius R sits at half-angle π/(2z) + inv φ − inv φR from
the tooth's centre line (inv φ = tan φ − φ, and cos φR = rb / R), from the
base circle to the tip circle (addendum m), with radial lines down to the
root (dedendum 1.25 m). [`model.ts`](model.ts) gives the pair's geometry,
the contacts along the line of action for an angle (the first a quarter of
a base pitch past P when tooth 0 points at the other gear), and gear 2's
angle for gear 1's, turned so the teeth mesh.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pinion teeth, Gear teeth | The tooth counts: the ratio is their quotient |
| Pressure angle | 14.5° (old standard), 20° (today's), 25° (stronger teeth) |
| Input speed, Input torque | For the numbers: output speed, torque, power, tooth force, sliding speed |

Presets: **Small pinion** (10 teeth: the roots would be undercut), **Equal
gears**.

## What to look for

Measured with module 4 mm:

- **17 and 40 teeth at 20°**: ratio 2.353, contact ratio 1.61, 114 mm
  between centres; 200 N m in gives 466 N m out (1% lost) and a 6.26 kN
  tooth force. Watch the number of pairs in mesh flick between one and
  two.
- **The pressure angle**: at 14.5° the contact ratio is 1.89 and the
  tooth force 6.08 kN; at 25°, 1.45 and 6.49 kN (more of it pushes the
  shafts apart, but the teeth are thicker at the root).
- **Undercut**: a cutter generating teeth on fewer than 2 / sin²φ teeth
  (17.1 at 20°, 31.9 at 14.5°, 11.2 at 25°) cuts away the flanks' roots;
  the panel warns. Drawn here as radial lines, which is what an undercut
  avoids interfering with.
- **Drag to turn** the pinion by hand and follow one contact point along
  the red line from where it enters to where it leaves.

The tests check that across a tooth pitch the outlines, turned at the
exact ratio, stay within 0.6 µm of touching and never overlap by more
than 0.1 µm, for four pairs and three pressure angles.

## Limits

- Spur gears only: helical gears (teeth at an angle, quieter, the norm in
  car gearboxes) share the same involute section.
- No backlash, profile shift, tip relief or undercut; no tooth bending.

## References

- Joseph E. Shigley, Charles R. Mischke and Richard G. Budynas,
  *Mechanical Engineering Design*, McGraw-Hill, the spur gears chapter.
- Faydor L. Litvin and Alfonso Fuentes, *Gear Geometry and Applied
  Theory*, 2nd edition, Cambridge University Press (2004), chapter 10.
- Leonhard Euler, "De aptissima figura rotarum dentibus tribuenda", Novi
  Commentarii Academiae Scientiarum Petropolitanae 5 (1760): the involute
  proposed for gear teeth.
