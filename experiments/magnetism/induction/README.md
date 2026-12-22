# Magnet and Coil

Move a magnet through a coil and a lamp lights. Drop one down a copper pipe
and it takes its time.

## The idea

Count the field lines that thread a coil: the **flux** Φ. While it changes
there is a voltage round the coil, `V = −dΦ/dt`. Hold the magnet still and
there is nothing, however strong it is. The minus sign is Lenz's law: the
current that flows makes a field that pushes the magnet back, and the work
done against that push is exactly the energy that lights the lamp.

A pipe is a stack of rings, each a coil of one turn with its ends joined. A
falling magnet drives a current in every ring it passes; the push grows with
speed until it equals the magnet's weight, and from then on it falls
steadily.

## How it works

[`ring.ts`](ring.ts):

- **The magnet** is replaced by the currents round its rim (Ampère's
  picture): a dozen loops or more.
- **The flux** of one loop through another on the same axis is Maxwell's
  formula of 1873, with two elliptic integrals (`elliptic`, by the
  arithmetic-geometric mean, which doubles its digits every round).
- **The coil**: `L dI/dt + R I = −dΦ/dt`, solved exactly over each step. The
  push on the magnet is `I dΦ/dz`.
- **The pipe**: a ring of height dz takes `(v dΦ/dz)²/R` of power, so the drag
  is `c v` with one number `c` for the whole pipe, and the settled speed is
  weight over `c`.

A test drives a magnet through the coil and finds the heat in the wire equal
to the work done, within 1%.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | The coil and lamp, or the pipe |
| Magnet's strength | Flux grows with it; the drag with its square |
| Turns of wire | More turns, more volts, and more wire to push through |
| Circuit closed | Open it: the voltage stays, the current and the push go |
| Swings a second | Faster means more volts for the same flux |
| Pipe's metal, Pipe's wall | How easily currents flow round it |

## What to look for

- **Two pulses, opposite ways**, for every pass: flux rising, then falling.
  The voltage is zero exactly when the flux is greatest.
- **6.4 cm/s** down a 2 mm copper pipe, 11 in aluminium, 24 in brass, 2.7 m/s
  in steel (if steel were not magnetic), and free fall in plastic.
- **Rings above and below** the falling magnet carry opposite currents: those
  above pull it up, those below push it up.

## Limits

- Magnet, coil and pipe share an axis; the magnet does not tumble.
- The pipe's currents are taken as following the magnet at once, which is
  right at these speeds.

## References

- James Clerk Maxwell, *A Treatise on Electricity and Magnetism* (1873),
  §701.
- Guillermo Donoso, Celso Ladera and Pablo Martín, "Magnet fall inside a
  conductive pipe: motion and the role of the pipe wall thickness", European
  Journal of Physics 30 (2009).
