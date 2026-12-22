# Magnetic Levitation

A ball hangs in the air under an electromagnet, held by nothing but quick
corrections.

## The idea

A magnet pulls a ball harder the closer it is: `F = C (i / g)²` for a current
`i` and a gap `g`. At one gap the pull exactly equals the weight. But nudge
the ball up a hair and the pull wins; down a hair, and the weight does. It is
a pencil on its point. Samuel Earnshaw proved in 1842 that this is not bad
luck: no arrangement of steady magnets can hold another steady one in the
air.

So do not be steady. Measure the gap, thousands of times a second, and
change the current: too low, pull harder; coming up too fast, ease off.
German and Chinese maglev trains hang under their rails this way, with
magnets that pull *up*.

## How it works

[`float.ts`](float.ts):

`i = i₀ + P (g − g₀) + D dg/dt + I ∫(g − g₀)`

- **P** answers distance. It must beat the magnet's own tendency to run away,
  `P > i₀ / g₀`.
- **D** answers speed. The coil's current lags what is asked of it by `τ`, and
  P acting late feeds the swing it is trying to stop; D must make up for
  that, `D > τ P`.
- **I** answers what lasts: a wrong guess at the weight.

Those two limits come from **Routh's test** on the equations near the balance
point, and are the green region of the map. A test tries gains just inside
and just outside.

The gap is read only so often and with a little error, and D works on the
difference of two readings, which makes the error worse. It is smoothed over
about a millisecond.

## Parameters and controls

| | |
|---|---|
| Hanging | A 50 g ball, or a train whose rail is uneven by a millimetre or two |
| Control on | Off: a steady current, balanced for a moment |
| P, D | In multiples of the least that can work with a perfect sensor |
| I | Cures a lasting error; too much makes it swing |
| Magnet's lag, Readings a second, Sensor's error | How good the hardware is |
| Click the map | Chooses P and D there |
| Click the ball | Knocks it down, as hard as *Knock* says |

## What to look for

- **Steady magnet**: it falls, or jumps up and sticks, and the time it takes
  to go is always about the same: a few hundredths of a second for this
  gap.
- **Only P**: it swings wider and wider. That is lag, not weakness.
- **Too few readings**: at 250 a second the green region shrinks from the
  top, because a late D is as bad as a late P.
- **Hit it harder** and it goes where the pull is too weak for the current
  there is. The map is only true near the balance point.

## Limits

- Up and down only; a real ball also centres itself sideways, which this
  magnet does for free.
- One number for lag; a real coil's lag changes with the gap.

## References

- Samuel Earnshaw, "On the nature of the molecular forces which regulate the
  constitution of the luminiferous ether", Transactions of the Cambridge
  Philosophical Society 7 (1842).
- Edward Routh, *A Treatise on the Stability of a Given State of Motion*
  (1877).
- Hyung-Suk Han and Dong-Sung Kim, *Magnetic Levitation: Maglev Technology
  and Applications* (2016).
