# Mesh

One surface from many contradicting measurements.

## The idea

Every photograph's depths ([Point Cloud](../points/README.md)) are a relief of the scene from one side, and no two agree. Averaging points does not help: which with which?

Average something else. Lay a grid over the scene, and let every place of it keep one number: **how far in front of the surface am I?** Each photograph gives its own answer: positive before what it saw, negative behind. Average the
answers. One picture saw the wall a little too near, another too far; in the mean the sign changes where the wall is.

The surface is then where the number is zero. Go through all cells of the grid. If its corners do not all have the same sign, the surface passes through it: put a corner of the mesh there, and join it to its neighbours.

## How it works

[`fuse.ts`](fuse.ts): `add` lets one photograph have its say. It is believed only within a narrow band about the surface, since behind it that camera saw nothing. `surface` lays the mesh (*surface nets*). See
[Isosurfaces](../../isosurfaces/README.md) for this and other ways.

Photographs are added one at a time, so that you can watch it settle.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Grid | How fine |
| Depths are believed within | The band |
| Agreement wanted | How much must be known of a place before there is a surface |
| Show | With colours, or the shape alone |

## What to look for

| Grid, band | Triangles | Kept-back photographs |
|---|---:|---:|
| 40, 15 cm | 5,000 | 20.2 dB |
| 88, 9 cm | 29,000 | 21.1 dB |
| 110, 3 cm | 33,000 | 16.2 dB |

- **A narrow band is worse**, however fine the grid. Measurements further apart than the band do not average; they lie side by side as two crumpled surfaces.
- **Shape alone** shows what colour hides: dents in the plinth, a ball like a potato.
- **The gleam is painted on.** The ball's highlight is an average over all sides, and does not move.
- **With 15 photographs** there are holes everywhere (14.8 dB).

## Limits

- What is thinner than two cells is lost.
- Colours sit at the corners of the mesh. Real programs lay the photographs on it as a texture, which looks far better than the shape is.

## References

- Brian Curless and Marc Levoy, "A Volumetric Method for Building Complex Models from Range Images", SIGGRAPH (1996).
- Sarah Gibson, "Constrained Elastic Surface Nets", MICCAI (1998).
- Richard Newcombe and others, "KinectFusion", ISMAR (2011): the same, live, with a depth camera in the hand.
