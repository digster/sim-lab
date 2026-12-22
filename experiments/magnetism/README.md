# Magnetism

Magnets, wires and iron, the fields round them, and what happens when they
move. Two facts run through all of it: a field pushes on a current, and a
changing field drives one.

## The problem

A magnetic field is an arrow at every point of space, and its lines never
start or stop: they come out of a magnet's north pole, go in at its south,
and run on through the inside. Fields are made by currents (Ampère), whether
in a wire or going round inside the atoms of a magnet.

Move a magnet and something new happens. Where the field through a loop of
metal **changes**, a voltage appears round the loop (Faraday, 1831), and if a
current can flow it flows so as to **resist the change** (Lenz). That one
sentence lights lamps, brakes roller coasters, turns motors without touching
them, and floats trains.

## The algorithms

| Algorithm | Shows | Solved by |
|-----------|-------|-----------|
| [Magnets and Filings](field-lines/README.md) | The field of magnets, wires and iron; attraction and repulsion | A closed formula for each magnet, at every pixel |
| [Magnet and Coil](induction/README.md) | A lamp lit by a moving magnet; a magnet floating down a copper pipe | Maxwell's formula for two loops, and a circuit equation |
| [Eddy Currents](eddy-currents/README.md) | The currents in a sliding sheet: brake and maglev | An exact answer for every ripple of the field, by FFT |
| [Motors](motors/README.md) | Four ways to keep a rotor turning | Circuit and rotor equations, 10,000 steps a second |
| [Magnetic Levitation](levitation/README.md) | A ball or a train held up by feedback | The motion, the sensor and the controller, step by step |

## What to look for

- **Lenz's law, three times.** The coil's push on the magnet, the pipe's drag,
  the sheet's brake: always against the motion, and gone when the circuit is
  opened or the pipe is plastic.
- **Speed changes what a current does.** The same sheet drags a slow magnet
  and lifts a fast one.
- **Steady magnets cannot hold anything up.** Try it in Magnets and Filings
  with loose magnets: they flip, slide off or slam together. Levitation needs
  motion or control.

## Further reading

- Michael Faraday, *Experimental Researches in Electricity*, First Series
  (1831).
- Edward Purcell and David Morin, *Electricity and Magnetism* (3rd ed.,
  2013).
- Richard Feynman, Robert Leighton and Matthew Sands, *The Feynman Lectures
  on Physics*, volume II, chapters 16 and 17:
  <https://www.feynmanlectures.caltech.edu/II_16.html>.
