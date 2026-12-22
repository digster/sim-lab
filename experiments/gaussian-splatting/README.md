# 3D Gaussian Splatting

One scene, forty-two photographs, and four ways to get it back.

## The problem

Walk round something and take pictures. Can a computer show it from a place where you never stood?

It has to guess what is there. *What it guesses in* decides what it can get right:

- a **point cloud** says: here is something, and it is this colour,
- a **mesh** says: here is a surface,
- a **radiance field** says: here space is so dense, and sends this colour that way,
- **Gaussian splats** say: here is a soft blob of this shape and colour.

The first two *measure*. They find how far off each pixel is, and put it there. The last two **learn**. They begin with nonsense, draw it, compare it with the
photographs, and change every number a little so that it would have been less wrong. After some thousand rounds it looks right from every side, and nobody
ever said what is where.

The scene is made to be hard: a polished ball that looks different from every side, a plant with leaves thinner than a pixel, a plain wooden plinth. All four get the
same pictures, 96 × 72 pixels each, and where each was taken from.

## The algorithms

Four photographs more are kept back, and serve to judge. How near a method comes to them is given in decibels: at 20 one can tell what it is, at 30 one has to look twice.
Every 3 dB halves the error (squared). Times are for one processor core.

| Algorithm | Kept-back photographs | Numbers to keep | Work | Shines, and is wrong, where |
|-----------|---:|---:|---:|---|
| [Point Cloud](points/README.md) | 18.2 dB | 453,000 | 9 s | Everything is there, and everything is rough |
| [Mesh](mesh/README.md) | 21.1 dB | 183,000 | 10 s | Closed and smooth; leaf tips are gone, the ball is a potato |
| [Radiance Field](field/README.md) | 29.0 dB | 2,116,000 | 64 s | Soft and right; a little out of focus |
| [Gaussian Splats](splats/README.md) | 31.4 dB | 115,000 | 60 s (29.7 dB after 4 s) | Crisp; strange close up |

(To the first two belongs the stereo that both begin with, 9 s.)

## What to look for

- **The ball.** Stereo asks: *is this the same spot in the next picture?* A reflection is not: it stays with you, not with the ball. So measuring fails there. The two that
  learn do not ask. Turn the scene and see the windows slide over the ball.
- **The leaves.** Thinner than a pixel, they are lost to anything with a grid. A splat is as thin as it needs to be.
- **Few photographs.** Set 9, and wait. The field and the splats still fit *their* photographs perfectly, but the kept-back ones get worse as they go on learning: 25.4 dB, then 24.8.
  They have begun to learn the photographs by heart.
- **What is it good for afterwards?** A mesh can be printed, lit anew and walked on. Splats can only be looked at.

## Further reading

- Bernhard Kerbl, Georgios Kopanas, Thomas Leimkühler and George Drettakis, "3D Gaussian Splatting for Real-Time Radiance Field Rendering", SIGGRAPH (2023).
- Ben Mildenhall and others, "NeRF: Representing Scenes as Neural Radiance Fields for View Synthesis", ECCV (2020).
- Richard Hartley and Andrew Zisserman, *Multiple View Geometry in Computer Vision* (2004).
