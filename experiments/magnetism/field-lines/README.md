# Magnets and Filings

Bar magnets, wires and lumps of iron to drag about, with the field drawn as
iron filings would show it.

## The idea

Sprinkle iron filings on paper over a magnet and each turns into a little
magnet itself, lines up with the field and sticks to its neighbours end to
end. The picture has two parts: the field, and a way of showing its
direction everywhere at once.

**The field.** A bar magnetised along its length acts outside as if its ends
were painted with "poles", north on one face and south on the other. Seen
end-on (everything here goes endlessly into the page), a strip of poles has
an exact formula: a logarithm along the strip and the angle it fills across
it. Inside the bar the magnetisation is added, which makes the lines close.
A wire's field runs round it in circles.

**The filings.** Scatter grains of noise over the picture; then let each
pixel walk a little way along the field, both ways, and average the grains
it meets. Along a field line neighbours average nearly the same grains, so
they look alike; across it they do not. That is **line integral convolution**
(Cabral and Leedom, 1993).

## How it works

- [`magnets.ts`](magnets.ts): `pull` is the field of one thing, `force` adds
  up the push of the others' field on its poles (or on its current), and
  `soften` magnetises iron, six rounds of everyone's field acting on
  everyone.
- [`main.ts`](main.ts): the same formulas in a fragment shader, 32 steps a
  pixel, redrawn only when something moves. Loose magnets drift through
  something thick as honey and bump into each other as solid bars.

Tests check that a small box anywhere, even half across a magnet's face, has
as much field coming out as going in, that the field round a wire adds up to
its current, and that two magnets push each other equally.

## Parameters and controls

| | |
|---|---|
| Scene | Magnets, wires, a coil cut through its axis, iron, a Halbach row |
| Show | Filings, or direction as colour and strength as brightness |
| Draw field lines | Lines followed out of each north pole |
| Magnets are free to move | Lets them go |
| Drag, scroll or Shift-drag | Moves one, turns one; R puts everything back |

## What to look for

- **A quiet spot** between like poles, where the fields cancel.
- **A coil looks like a bar magnet** from outside, and its field inside is
  nearly even.
- **Iron gathers the field in**: lines bend out of their way to go through
  it.
- **The Halbach row**, magnets turned a quarter each: a strong field on one
  side, almost nothing on the other. Fridge magnets and maglev trains are
  built like that.

## Limits

- Two dimensions: fields fall off as 1/r² from a magnet here, not 1/r³.
- A magnet keeps its strength whatever field it is in; iron is one even
  magnet a lump.

## References

- Brian Cabral and Leith Leedom, "Imaging Vector Fields Using Line Integral
  Convolution", SIGGRAPH (1993).
- Klaus Halbach, "Design of permanent multipole magnets with oriented rare
  earth cobalt material", Nuclear Instruments and Methods 169 (1980).
