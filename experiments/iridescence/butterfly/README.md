# Butterfly Wing

The blue of a morpho, seen from an aeroplane above the forest, and brown when ground to dust.

## The idea

The wing is tiled with scales. Every scale carries long ridges, and every ridge is a tiny set of **shelves**: about eight, of clear chitin, some 90
nanometres thick, with 100 nanometres of air between.

At the top and bottom of every shelf a little light is thrown back. The echoes from all the shelves add up if each has come a whole wavelength further
than the one before. For shelves of index *n* and thickness *a*, and gaps *b*, straight on, that is when

```
wavelength = 2 (n a + b) = 2 (1.42 × 90 + 102) = 460 nm
```

which is blue. All else goes through, and is drunk by the black melanin beneath.

(The *n* is 1.42 and not the 1.56 of chitin, since ridges fill only about three quarters of the scale.)

## How it works

- [`stack.glsl`](../shared/stack.glsl) adds up **all** the echoes, also those that go to and fro many times, with a small matrix for every layer (Abelès, 1950).
- [`wing.frag`](wing.frag) does that for forty wavelengths and 256 slants, once, and keeps the colours as a table.
- [`butterfly.frag`](butterfly.frag) draws the butterfly and looks the colours up. The angle that counts is the one half way between lamp and eye.
- Ridges are narrow and not quite alike. So a wing spreads its blue widely **across** the ridges and hardly along them.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Gaps filled with | Air, water, alcohol, oil |
| Shelves, their thickness, the gaps | |
| Unevenness of the shelves | |
| Flapping, Wings raised | |

## What to look for

- **Dip it in alcohol.** Light is slower in alcohol, so the same gaps are longer to it, and the wing turns green. A real one does, and is blue again when dry.

  | Gaps filled with | Strongest at | Sent back there |
  |---|---:|---:|
  | Air | 450 nm, blue | 94% |
  | Water | 540 nm, green | 56% |
  | Alcohol | 548 nm, green | 46% |
  | Oil of nearly the index of chitin | 594 nm | 3% |

  In oil there is nothing left to throw light back: the wing goes brown.
- **How many shelves?**

  | Shelves | 1 | 2 | 4 | 8 | 14 |
  |---|---:|---:|---:|---:|---:|
  | Sent back | 26% | 50% | 81% | 94% | 95% |

  Eight are nearly as good as any number. Nature stopped there.
- **Flapping makes it flash.** Raise the wings, and blue goes to violet and then to dark. In the forest a morpho seems to blink its way along.
- **From below** it is brown, with eye spots. That is pigment.

## Limits

- Shelves are taken as endless flat sheets. In truth they are 300 nanometres wide, and light bends round them, which is why a real morpho stays blue to larger
  angles than this one.
- The outline and the markings are drawn after the genus, not after one species.

## References

- Peter Vukusic, Roy Sambles, Christopher Lawrence and Robert Wootton, "Quantified interference and diffraction in single *Morpho* butterfly scales", Proceedings
  of the Royal Society B 266 (1999).
- Shuichi Kinoshita, Shinya Yoshioka and Kenji Kawagoe, "Mechanisms of structural colour in the *Morpho* butterfly", Proceedings of the Royal Society B 269 (2002).
- Florin Abelès, "Recherches sur la propagation des ondes électromagnétiques sinusoïdales dans les milieux stratifiés", Annales de Physique 12 (1950).
