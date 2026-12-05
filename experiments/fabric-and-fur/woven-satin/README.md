# Woven Satin

Woven cloth yarn by yarn: highlights that follow the threads, and satin's
glossy sheen.

## The idea

Woven cloth is two sets of yarns at right angles: the **warp**, lengthwise,
and the **weft**, across. The **weave** says which is on top at each
crossing:

- **plain**: over one, under one, a checkerboard (cotton, linen);
- **twill**: over two, under one, shifted by one each row, which makes
  diagonal ribs (denim);
- **satin**: over four, under one, shifted by two: long "floats" of warp lie
  on top, so the surface is smooth and the fibres are aligned over large
  areas.

A yarn is a bundle of fibres. A fibre reflects light into a cone around its
direction `t` (Kajiya and Kay), so a yarn's highlight is a streak across
it, strongest where `sin(t, h)` is largest (`h` the half vector). Satin's
long, aligned floats make the streaks line up into one broad sheen that
sweeps across the cloth as it moves. When warp and weft are dyed
differently, the highlights switch between them with the angle: **shot**
silk.

## How it works

All in [`cloth.frag`](cloth.frag), with the cushion and studio in
[`../shared/fabric.glsl`](../shared/fabric.glsl), a simplified take on
Irawan and Marschner's (2012) model:

1. The cloth's directions on the surface (weft along x, warp along z) and
   the thread grid at *Threads per unit*.
2. In each cell, which yarn is on top (`warpUp`, by the weave), where the
   point is across the yarn (it is round, so the normal turns across it)
   and along it (a yarn dips into the cloth where it goes under).
3. Lambert for the yarn's colour; the fibre highlight from the yarn's
   direction, twisted slightly; dark grooves between yarns.
4. **Filtering.** Once a thread is smaller than about two pixels its detail
   would only alias into moiré. The shader measures the thread's size on
   screen (`fwidth`) and blends towards the cloth's average look: flat,
   with warp and weft each lit in proportion to the share of the surface
   they cover (plain 1/2, twill 2/3, satin 4/5 warp). Close up you see
   yarns; further away, the sheen they add up to.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Weave | Plain, twill or satin |
| Warp colour, Weft colour | The two yarns' dyes; different colours make shot fabric |
| Threads per unit | Fineness of the weave |
| Fibre shininess | Narrow (silk) or broad (cotton) highlights |
| Gloss | Strength of the fibre highlights |

## What to look for

- **The sheen moves.** Orbit round the cushion: satin's sheen slides
  across it along the warp.
- **Shot silk.** Red warp, blue weft: the cushion is pink, red or violet
  depending on which yarns' highlights face you.
- **Weaves close up.** Zoom in (scroll): the satin's long floats, the
  twill's diagonals, the plain weave's checkerboard.
- **Denim and cotton** are matte: low shininess and gloss.

## Limits

- Yarns are lit as single fibre bundles; real yarns are twisted plies and
  scatter light between fibres.
- No transmission through the cloth, and the cushion's sides reuse the top's
  directions.

## References

- Piti Irawan and Steve Marschner, "Specular Reflection from Woven Cloth",
  ACM Transactions on Graphics (2012).
- James T. Kajiya and Timothy L. Kay, "Rendering Fur with Three Dimensional
  Textures", SIGGRAPH (1989).
- Kavita Bala's and Steve Marschner's groups' work on cloth appearance, for
  example Shuang Zhao et al., "Building Volumetric Appearance Models of
  Fabric Using Micro CT Imaging", SIGGRAPH (2011).
