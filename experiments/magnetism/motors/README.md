# Motors

A field pushes on a current. The trick of a motor is to keep the push going
the same way round.

## The idea

Put a loop of current between a north and a south pole and it turns until it
lies across the field, and stops. To go on, something has to change at the
right moment:

- **Brushed.** The rotor's coils get their current through a split ring, the
  **commutator**, which swaps its direction as each coil passes the top. A
  battery is enough.
- **Synchronous.** Turn it inside out: the magnet is the rotor, and three
  coils round it carry currents a third of a cycle apart. Together they make
  a field that *turns*, and the magnet follows.
- **Brushless.** The same, but a sensor watches the rotor and the electronics
  keep the field a quarter turn ahead, where it pushes hardest. Drones,
  cars and fans.
- **Induction.** No magnet at all: the turning field sweeps past copper bars
  in the rotor, drives currents in them, and drags those round. Tesla's
  motor (1888), in every washing machine and most of industry.

## How it works

[`motor.ts`](motor.ts), 10,000 steps a second. A coil that turns in a field
also makes a voltage, `K ω`, which works against the supply; the current is
what is left over, and that is what sets a brushed motor's top speed. The
induction motor keeps track of its rotor's own flux, which follows the
stator's field with a lag. `steady` holds the textbook curves the chart
draws; a test runs each motor and finds it on its curve.

The picture turns slower than the motor by the factor given, or the eye
would see a blur.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Motor | One of the four |
| Brake on the shaft | The load it turns against |
| Battery | The brushed motor's volts |
| Turning field's strength, turns a second | For the other three; the brushless motor treats the second as its top speed |
| Drawn slower | Only for the eye |

## What to look for

- **Where the curves meet.** A motor settles where its torque equals the
  brake's. Load the brushed motor and it slows along a straight line.
- **Out of step.** The synchronous motor holds its speed exactly, whatever
  the load, falling further and further behind the field, up to a quarter
  turn. Past that it lets go, and the field sweeps by without it.
- **It cannot start itself.** Set a synchronous motor's field to 50 turns a
  second and the rotor only trembles. An induction motor starts by itself, if
  the brake is light: its pull at rest is about a quarter of its best.
- **Slip.** The induction rotor always turns a little slower than the field.
  If it caught up nothing would change in its bars, and there would be no
  push.

## Limits

- Ideal shapes: no cogging, no iron saturating, no heating.
- The induction motor is fed fixed currents rather than a fixed voltage,
  which makes its best torque come at a smaller slip than a mains motor's.

## References

- Nikola Tesla, "A New System of Alternate Current Motors and Transformers",
  Transactions of the AIEE 5 (1888).
- Austin Hughes and Bill Drury, *Electric Motors and Drives* (5th ed.,
  2019).
