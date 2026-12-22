# Holographic Foil

Trading cards, gift wrap, the seal on a banknote.

## The idea

Take [a grating](../grating/README.md), cut it into thousands of patches, and turn each its own way. A patch shines only if a lamp, you and its
grooves happen to stand right to one another, and then in **one** pure colour. The rest stay dark. Move, and it goes out and others light up.
That is what sparkles.

Now choose the directions with care. Draw twelve pictures. Cut the card into dots, and give every twelfth dot to the first picture, with the
grooves of all of them at 0°; the next dots to the second picture, at 15°, and so on. As you tilt the card, a lamp fits one direction after the
other, and the twelve pictures light up in turn: a **film without electricity**. Banknotes carry it because nobody can print it.

## How it works

`patchAt` in [`foil.frag`](foil.frag) gives for every place the direction and distance of its grooves, by one of four designs. The rest is the
same `grating` as on the disc.

| Design | Direction of the grooves |
|---|---|
| Sparkling squares | Chance |
| Rosettes | Round the middle of each, so that a cross of light turns in it |
| Cracked ice | Chance, in cells round chance points (Worley's noise) |
| A picture that moves | By which of the twelve pictures the dot belongs to |

## Parameters

| Parameter | Effect |
|-----------|--------|
| Design, Size of the patches | |
| Grooves further apart | Other colours at the same tilt |
| Unevenness of the grooves | How exactly a patch must point. Low: few flashes, hard ones |
| Crumpled | Folds, each tilting all on one side of it |
| Lamps of, Lamps, Sway | |

## What to look for

- **A picture that moves**, with one lamp: the star turns, the ring breathes, the wave runs, as the card sways. With four lamps, four pictures show
  at once, and it is a mess. Look at a banknote under one lamp, not under many.
- **Rosettes** all show the same cross at the same time, since each has every direction in it.
- **Neighbouring patches of one colour** never happen in the squares. Their pitch is by chance too.
- **Daylight against a fluorescent tube**: under the tube most patches stay dark.

## Limits

- In the moving picture only one dot in twelve shines, so each is drawn brighter than foil could be.
- These are gratings in patterns, called dot-matrix holograms. A true hologram records the light of an object and has depth.

## References

- Jos Stam, "Diffraction Shaders", SIGGRAPH (1999).
- Rudolf van Renesse, *Optical Document Security* (2005), on kinegrams and how banknotes use them.
- Steven Worley, "A Cellular Texture Basis Function", SIGGRAPH (1996).
