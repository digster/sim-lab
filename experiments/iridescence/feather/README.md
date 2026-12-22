# Peacock Feather

Violet, blue, bronze and green, all from one black pigment.

## The idea

From the shaft of the feather grow **barbs**, and from every barb two rows of **barbules**, each a flat blade a tenth of a millimetre long. Cut one through and look with
an electron microscope: under its skin lie rods of melanin in neat rows, with air between them. It is a crystal, and it works for light as the shelves of
[a butterfly's wing](../butterfly/README.md) do.

The four colours of the eye are built **the same way**. Only the distance from row to row is different, by some twenty nanometres:

| Zone | Row to row | Strongest at |
|---|---:|---:|
| Heart | 134 nm | 430 nm, violet |
| Round it | 148 nm | 476 nm, blue |
| Green | 166 nm | 534 nm, green |
| Bronze | 192 nm, half as many rows | 622 nm, and widely spread |

So a growing feather need only space its rods a few nanometres wider here than there, and it paints an eye.

## How it works

- [`lattice.frag`](lattice.frag) treats the rows as a stack: a layer rich in melanin, a layer rich in air, and so on. For each zone it works out the colour at 256 slants, once.
- [`feather.frag`](feather.frag) finds for every place its barb (curves leaving the shaft), its barbule (fine blades along the barb), and its zone. Barbules are slightly hollow, and turn a
  little by chance, so each shows its colour at its own moment.
- Outside the eye the barbs stand apart and wave.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Row to row, in each zone | Slide one and watch that zone go through the spectrum |
| Rows of rods | |
| Swollen | All four at once, as if damp |
| Wind | |

## What to look for

- **Swell it by a tenth**: the heart goes blue, the blue goes green, the green goes yellow and the bronze goes red.
- **One row only**: 19 to 20% comes back at any wavelength, and the feather is grey-brown. That is all the colour melanin has. White peacocks have no melanin: light
  from deeper down washes out what colour there is.
- **Bronze is a mixture.** With fewer rows the choice is less strict: 162 nanometres wide, against 85 to 106 for the others.
- **Look from the side** and the colours slide towards violet, blades first at the edges.

## Limits

- Distances are chosen for the colours they give here. Measured ones run from 140 to 185 nm, in the same order.
- A true lattice has rows in both directions, and colours of its own from the side.

## References

- Jian Zi and others, "Coloration strategies in peacock feathers", Proceedings of the National Academy of Sciences 100 (2003).
- Robert Hooke, *Micrographia* (1665), observation 36.
