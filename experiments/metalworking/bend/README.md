# Bending a Bar

A flat bar in a vice is bent, let go, and does not stay where it was put.

## The idea

Bend a bar and its outside is stretched, its inside squeezed, and a line down
the middle is neither. How much a layer is stretched depends only on how far
it is from the middle. Near the faces that is more than the metal can bear and
it flows; near the middle it is still a spring.

Let go, and the spring in every layer pulls back. But the layers that flowed
are now too long for the shape the core wants, so the bar stops part of the
way: that is **springback**. In what is left the layers still disagree. The
face that was stretched ends up *squeezed*, the core beside it pulled.

## How it works

[`bar.ts`](bar.ts) has 56 pieces along the bar, each with 14 layers from the
middle to the face (the other half mirrors them).

- **A layer** (`answer`) is a tensile test: stress grows with stretch to the
  yield stress, then the metal flows and hardens a little. Half of the
  hardening shifts the range in which it springs, so bending back the other
  way is easier than going on (the **Bauschinger effect**).
- **A piece** adds up its layers' push times their distance from the middle:
  its moment.
- **The bar** (`pull`): the held end is tied to your hand by a stiff spring,
  and each piece must carry that pull times its lever arm. Newton's method;
  since the pieces only meet through one point, 56 equations fall apart into
  56 divisions and one 2 × 2 solve.
- **Heat** (`warm`) spreads along the bar and leaves by glow and air.

The machine bends to the angle asked for, sees how far short the bar ends up,
and aims the next one that much further.

## Parameters and controls

| | |
|---|---|
| Metal, Thickness | Springback goes with strength over (stiffness × thickness) |
| Bent at | The bar's temperature as it goes into the vice |
| Wanted angle | What the machine is after |
| Overbend | Off, it makes the same mistake every time |
| Colour | Stress, how much each layer has flowed, or heat |
| Drag, Shift-drag, R | Bend it yourself; a torch; a new bar |

## What to look for

Bent to 90° and let go:

| Bar | Comes back to | Left in the face |
|---|---:|---:|
| Mild steel, 4 mm | 75° | 111 MPa squeeze |
| Mild steel, 8 mm | 82° | 111 MPa |
| Mild steel, 16 mm | 86° | 111 MPa |
| Copper, 8 mm | 86° | 31 MPa |
| Aluminium, 8 mm | 69° | 106 MPa |
| Spring steel, 8 mm | 53° | 567 MPa |
| Mild steel, 8 mm, at 900 °C | 89° | 8 MPa |

- **The machine learns in one go.** Its second bar is within 2° of 90, even
  in spring steel, which has to be bent to 140°.
- **The loop** in the lower chart: up along a straight line, over a knee, along
  nearly flat, and down along a line as steep as the first.
- **Put a torch to a finished bend.** Its locked-in stress fades as it reaches
  red heat: that is stress relieving.

## Limits

- The bar only bends; it is not stretched, and its section does not flatten.
- Creep (hot metal slowly giving way) is left out, so real hot bends spring
  back less still.

## References

- Stephen Timoshenko, *Strength of Materials*, Part II (3rd ed., 1956),
  chapter 9.
- William Hosford and Robert Caddell, *Metal Forming: Mechanics and
  Metallurgy* (4th ed., 2011), chapter 12.
