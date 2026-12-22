# Gaussian Splats

A scene as five thousand soft blobs.

## The idea

A **splat** is a small cloud, dense in the middle and fading outwards: a Gaussian in three dimensions. Stretch it and turn it, and it may be a grain, a needle or a pancake. Give it a colour and say how solid it is.

**Drawing** is easy. Seen from any side, a 3D Gaussian is an ellipse with soft edges. Sort them by distance, and lay one over the other. No ray is ever followed; a graphics card does millions.

**Learning** is drawing backwards. For each pixel that came out wrong: which splats lie there, and what if each were a little more to the left, larger, turned, redder, more solid? Add up what all pixels say to a splat, and move it a little that way.

**Growing.** Some places need more splats than they have. One notices: a splat that ought to cover two things is pulled to and fro by its pixels and gets nowhere. So every hundred steps, those most restless are doubled if small, and split if large. Those that have
faded are taken away.

## How it works

[`splat.ts`](splat.ts), all of it:

- `project` carries each splat's three axes into the picture. Seen near the edge a blob is askew, which the formula has to allow for.
- `render` sorts and blends.
- `backwards` goes from the last splat to the first, and undoes the blending as it goes, so nothing need be stored. It collects, for each splat, how the error grows with its place, axes, turn, solidity and colour. 23 numbers each, derived by hand, and
  compared with small steps in the tests.
- `learn` moves everything (Adam), `tend` doubles, splits and clears.

It begins with 2,500 points that [stereo](../points/README.md) found, in 14 of the photographs.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Begin | At stereo's points, or anywhere |
| Splats to begin with, at most | |
| How restless before splitting | |
| Colour depends on the side | Nine numbers of each splat's 23 |
| Show | The picture, or every splat as a stone, cut off at one half axis |

## What to look for

- **As stones.** Pancakes lie on the plinth like fish scales, needles make the leaves. Nobody told them to.

| | Splats | After 250 steps | 1,000 | 3,000 |
|---|---:|---:|---:|---:|
| Usual | 5,000 | 29.7 dB | 31.0 | 31.4 |
| Begun anywhere, 1,000 grey ones | 4,091 | 26.3 | 30.3 | 31.2 |
| 300 at most | 300 | 24.1 | 25.4 | 25.6 |
| Colour the same from all sides | 5,000 | 29.3 | 30.4 | 31.3 |
| 9 photographs | 4,061 | 25.4 | 25.2 | 24.8 |

- **Four seconds** of work are enough for what takes the field a minute.
- **Three hundred splats**, 6,900 numbers, make a better likeness than the mesh.
- **It hardly matters where they begin**, given time.
- **Colour by direction matters little** here: gleams are made by splats that hang *behind* the surface, as mirror images do. More of the ball's splats lie inside
  it than on it (215 against 161).
- **Go close.** From the photographs' distance it is perfect. Nearer than any camera was, it comes apart into brush strokes.

## Limits

- They are sorted by their middles. Two large ones that cross swap places all of a sudden as you turn.
- Direction is one step only (*spherical harmonics* of the first degree); the original has three.
- Real scenes take a million splats and a graphics card to learn them.

## References

- Bernhard Kerbl, Georgios Kopanas, Thomas Leimkühler and George Drettakis, "3D Gaussian Splatting for Real-Time Radiance Field Rendering", SIGGRAPH (2023).
- Matthias Zwicker, Hanspeter Pfister, Jeroen van Baar and Markus Gross, "Surface Splatting", SIGGRAPH (2001): elliptical splats, long before anyone learned them.
- Lee Westover, "Footprint Evaluation for Volume Rendering", SIGGRAPH (1990).
