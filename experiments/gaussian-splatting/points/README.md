# Point Cloud

How far off is each pixel? Ask the neighbours.

## The idea

Hold up a finger and close one eye, then the other: it jumps against the wall. Near things jump further. Two pictures from different places hold the same knowledge.

1. **Sweep.** For each pixel, try 56 distances. For each distance work out where that spot would fall in the pictures taken from nearby. Where 5 × 5 pixels round it look the same
   there as here, the distance is right.
2. **Confirm.** Chance agrees too, now and then. So a point counts only if at least two other photographs, doing the same for themselves, found a surface at the same place.
3. **Put it there**, in its colour.

This is photogrammetry. Maps are made so, and film sets, from ten thousand times as many pixels.

## How it works

[`stereo.ts`](../shared/stereo.ts): `sweep` is step 1. Patches are compared by how their light and dark run, not by brightness (*normalised cross-correlation*). Distances are tried evenly in 1/z, for that is how far
things jump. Between two steps the best is found with a parabola. `confirm` is step 2, `gather` step 3, with one averaged point in every small cube.

The photographs are taken in [`scene.ts`](../shared/scene.ts), by following rays into shapes given as distances. Nothing else of that file is ever used.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Photographs | |
| Others that must agree | At 0 every guess is believed |
| Likeness wanted | |
| One point in every | |
| Size of the points | |

## What to look for

| Others that must agree, likeness | Points | Kept-back photographs |
|---|---:|---:|
| None, 0.30 | 110,000 | 13.5 dB |
| Two, 0.75 | 75,500 | 18.2 dB |
| Four, 0.92 | 29,700 | 19.7 dB |

- **Believe less, get more.** Fewer points, but right ones.
- With **15 photographs** it is the other way about: asking for four that agree leaves 2,500 points and 13.2 dB. There are not enough neighbours.
- **The ball** is speckled. Of its points two in three lie *inside* it: its reflections were found where mirror images are, behind the surface.
- **Outlines are fat.** A patch of 25 pixels that holds a little of the leaf goes to the leaf's distance, all of it.
- **Plain wood is harder than the checkered box.** Where all looks alike, all agrees.

Half of all points lie within a few centimetres of the truth, from 3.6 m away and with 96 pixels across.

## Limits

- The backdrop's colour is known, and left out. Without that, bits of it stick to every outline.
- Real programs first have to find out where the photographs were taken. Here it is given.

## References

- Robert Collins, "A Space-Sweep Approach to True Multi-Image Matching", CVPR (1996).
- Yasutaka Furukawa and Jean Ponce, "Accurate, Dense, and Robust Multi-View Stereopsis", IEEE PAMI 32 (2010).
- Johannes Schönberger and others, "Pixelwise View Selection for Unstructured Multi-View Stereo", ECCV (2016), on which COLMAP is built.
