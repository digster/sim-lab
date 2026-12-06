# Flat Space

The black hole and its disk with gravity's effect on light switched off:
every ray goes straight. Not a picture of anything real; the baseline the
other two algorithms are measured against.

## The idea

Draw the scene as an ordinary ray tracer would ([`flat.frag`](flat.frag)):
from the camera, each pixel's ray is a straight line. It may meet the
event horizon (a black ball of radius 2M), cross the disk (a flat ring
in the plane y = 0 from r = 6M outwards) or carry on to the stars, and
it sees whichever comes first.

The disk's light is computed exactly as in the other two algorithms
([`../shared/space.glsl`](../shared/space.glsl), `diskLight`), including the
Doppler and gravitational shifts, so that when you compare, the only
difference is the light's path.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Disk outer radius | Where the disk ends, in units of M |
| Hottest gas | The temperature just outside the disk's inner edge (the profile peaks at r ≈ 8.2M) |
| Doppler and gravitational shifts | On: the side moving towards you is bluer and brighter |
| Exposure | Brightness, in stops |
| Show | The light, or the shift as colour (blue up, red down) |

## What to look for

- **A ring and a ball.** Seen from nearly edge on, the disk is a thin
  ellipse and the horizon a small black ball poking through its middle.
- **Beaming without bending.** The left side (gas coming towards you) is
  brighter than the right: that much does not need gravity bending light,
  only the gas's speed.

## Limits

It is wrong on purpose: near a black hole, no light travels in straight
lines.

## References

- See the experiment's [README](../README.md).
