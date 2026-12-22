# Ink on Absorbent Paper

Chinese and Japanese painters use paper that drinks. The brush does not leave a puddle but a wet place, which grows.

## The idea

Paper like this is a felt of fibres, and water creeps through the gaps. Follow the water as **portions**: at every place nine
of them, one at rest and eight on the way to a neighbour. In every step

1. the portions at a place are **evened out** a little, as jostling does,
2. each **moves on** to the place it is headed for, or
3. is **turned back**, in part, by the fibres between.

Averaged over many portions that is how water flows. It is the lattice Boltzmann method, and it handles a maze of obstacles better
than anything that works with pressure and speed.

One rule more makes it ink. A dry place **lets no water in** until its neighbour holds enough. So a wet place stops growing when
its water has spread thin, and where a fibre lies across the edge, water is drawn in sooner: whiskers.

Ink goes with the water that crosses, and little by little catches in the fibres. When a place dries, all of it does.

## How it works

- [`fibres.frag`](fibres.frag) throws down some nine fibres for every square of 24 places, once, and works out from them how
  freely water passes and how much must be waiting at the door.
- [`lattice.glsl`](lattice.glsl) has the evening out (`gives`) and the door (`passes`).
- [`water.frag`](water.frag) adds up the nine portions; [`lines.frag`](lines.frag) and [`diagonals.frag`](diagonals.frag) move
  eight of them.
- [`stain.frag`](stain.frag) moves the ink. Two neighbours always exchange water, even when neither gains; only the *difference* carries
  ink, or it would spread by itself and blur.
- [`brush.frag`](brush.frag) holds the picture: bamboo in 38 strokes, each with a brush darker on one side than on the other.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Begin with | Bamboo, drops, one circle in one breath, or nothing |
| Glue in the paper | Painters call it size. Without it paper drinks; with much of it ink stays where it is put |
| Unevenness of the fibres | At 0 the paper is the same everywhere |
| Ink clings to the fibres | |
| Drying | |
| Show | The picture, the water, or the fibres |

## What to look for

The drops, from little water to much. Their radius afterwards, and how ragged the edge is (its length, against a circle's):

| Paper | Little water | More | More | Most |
|---|---|---|---|---|
| Little glue | 20, smooth | 29, 1.6 times | 32, 1.3 times | 34, 1.4 times |
| Much glue | 20, smooth | 21, smooth | 23, 1.7 times | 25, 1.7 times |
| Little glue, even fibres | 20, smooth | 33, smooth | 39, 1.1 times | 43, 1.3 times |

- **Glue holds ink in place**, nearly whatever the amount of water.
- **Fibres make it ragged**, and keep it smaller too: they are in the way.
- **Pale ink spreads as far as dark.** Going from below upwards the ink gets eight times as strong and nothing else changes.
- **In the circle** the brush runs dry on its way round, and the paper shows between its hairs.

## Limits

- The brush is a disc whose width changes, not a bundle of hairs that splays.
- Real soot clogs the paper it settles in. Here fibres stay as open as they were.

## References

- Nelson Chu and Chiew-Lan Tai, "MoXi: Real-Time Ink Dispersion in Absorbent Paper", SIGGRAPH (2005).
- Shiyi Chen and Gary Doolen, "Lattice Boltzmann Method for Fluid Flows", Annual Review of Fluid Mechanics 30 (1998).
